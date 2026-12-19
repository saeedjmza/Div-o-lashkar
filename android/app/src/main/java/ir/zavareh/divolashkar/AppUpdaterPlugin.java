package ir.zavareh.divolashkar;

import android.content.Context;
import android.content.Intent;
import android.content.pm.PackageInfo;
import android.content.pm.PackageManager;
import android.net.Uri;
import android.os.Build;
import android.provider.Settings;

import androidx.core.content.FileProvider;

import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

import java.io.BufferedInputStream;
import java.io.File;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.atomic.AtomicBoolean;

@CapacitorPlugin(name = "AppUpdater")
public class AppUpdaterPlugin extends Plugin {
    private static final int MAX_REDIRECTS = 6;
    private static final int CONNECT_TIMEOUT_MS = 15000;
    private static final int READ_TIMEOUT_MS = 30000;

    private final ExecutorService executor = Executors.newSingleThreadExecutor();
    private final AtomicBoolean cancelled = new AtomicBoolean(false);
    private volatile boolean isDownloading = false;

    @PluginMethod
    public void getAppInfo(PluginCall call) {
        try {
            Context context = getContext();
            PackageManager pm = context.getPackageManager();
            String packageName = context.getPackageName();
            PackageInfo info = getPackageInfoCompat(pm, packageName);

            long versionCode;
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
                versionCode = info.getLongVersionCode();
            } else {
                versionCode = getLegacyVersionCode(info);
            }

            JSObject ret = new JSObject();
            ret.put("packageName", packageName);
            ret.put("versionName", info.versionName != null ? info.versionName : "1.0.0");
            ret.put("versionCode", versionCode);
            ret.put("canRequestInstallPackages", canInstallPackages(context));
            call.resolve(ret);
        } catch (Exception e) {
            call.reject("Could not read installed app info: " + e.getMessage(), e);
        }
    }

    @PluginMethod
    public void canRequestPackageInstalls(PluginCall call) {
        JSObject ret = new JSObject();
        ret.put("allowed", canInstallPackages(getContext()));
        call.resolve(ret);
    }

    @PluginMethod
    public void openInstallSettings(PluginCall call) {
        try {
            Context context = getContext();
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                Intent intent = new Intent(Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES);
                intent.setData(Uri.parse("package:" + context.getPackageName()));
                intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                context.startActivity(intent);
            } else {
                Intent intent = new Intent(Settings.ACTION_SECURITY_SETTINGS);
                intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                context.startActivity(intent);
            }
            JSObject ret = new JSObject();
            ret.put("opened", true);
            call.resolve(ret);
        } catch (Exception e) {
            call.reject("Could not open install permission settings: " + e.getMessage(), e);
        }
    }

    @PluginMethod
    public void cancelDownload(PluginCall call) {
        cancelled.set(true);
        JSObject ret = new JSObject();
        ret.put("cancelled", true);
        call.resolve(ret);
    }

    @PluginMethod
    public void downloadAndInstall(PluginCall call) {
        String rawUrl = call.getString("url", "");
        String rawFileName = call.getString("fileName", "div-o-lashkar-update.apk");

        if (rawUrl == null || !rawUrl.startsWith("https://")) {
            call.reject("INVALID_URL: Download URL must use HTTPS.");
            return;
        }

        Context context = getContext();
        if (!canInstallPackages(context)) {
            JSObject ret = new JSObject();
            ret.put("status", "permission-required");
            call.resolve(ret);
            return;
        }

        if (isDownloading) {
            call.reject("DOWNLOAD_IN_PROGRESS");
            return;
        }

        String safeFileName = sanitizeFileName(rawFileName);
        cancelled.set(false);
        isDownloading = true;

        executor.execute(() -> {
            HttpURLConnection conn = null;
            File outputFile = null;
            try {
                File updatesDir = new File(context.getCacheDir(), "updates");
                if (!updatesDir.exists() && !updatesDir.mkdirs()) {
                    throw new IOException("Unable to create updates cache directory.");
                }

                // Remove stale cached APKs to keep storage clean
                File[] existing = updatesDir.listFiles();
                if (existing != null) {
                    for (File file : existing) {
                        if (file.isFile() && file.getName().endsWith(".apk")) {
                            //noinspection ResultOfMethodCallIgnored
                            file.delete();
                        }
                    }
                }

                outputFile = new File(updatesDir, safeFileName);
                conn = openConnectionWithRedirects(rawUrl);

                int responseCode = conn.getResponseCode();
                if (responseCode != HttpURLConnection.HTTP_OK) {
                    throw new IOException("Server returned HTTP " + responseCode);
                }

                long totalBytes = conn.getContentLengthLong();
                long receivedBytes = 0;
                int lastPercent = -1;

                emitProgress("downloading", 0, 0, totalBytes);

                try (InputStream in = new BufferedInputStream(conn.getInputStream());
                     FileOutputStream out = new FileOutputStream(outputFile)) {
                    byte[] buffer = new byte[16 * 1024];
                    int read;
                    while ((read = in.read(buffer)) != -1) {
                        if (cancelled.get()) {
                            throw new InterruptedException("Download cancelled by user.");
                        }
                        out.write(buffer, 0, read);
                        receivedBytes += read;

                        int percent = totalBytes > 0
                                ? (int) Math.min(100, (receivedBytes * 100L) / totalBytes)
                                : -1;
                        if (percent != lastPercent || receivedBytes == totalBytes) {
                            lastPercent = percent;
                            emitProgress("downloading", Math.max(0, percent), receivedBytes, totalBytes);
                        }
                    }
                    out.flush();
                }

                if (outputFile.length() == 0 || (totalBytes > 0 && outputFile.length() != totalBytes)) {
                    throw new IOException("Downloaded APK file is incomplete.");
                }

                emitProgress("installing", 100, receivedBytes, totalBytes);
                launchPackageInstaller(context, outputFile);

                JSObject ret = new JSObject();
                ret.put("status", "installing");
                ret.put("bytes", outputFile.length());
                call.resolve(ret);
            } catch (InterruptedException ie) {
                if (outputFile != null && outputFile.exists()) {
                    //noinspection ResultOfMethodCallIgnored
                    outputFile.delete();
                }
                emitProgress("cancelled", 0, 0, 0);
                JSObject ret = new JSObject();
                ret.put("status", "cancelled");
                call.resolve(ret);
            } catch (Exception e) {
                if (outputFile != null && outputFile.exists()) {
                    //noinspection ResultOfMethodCallIgnored
                    outputFile.delete();
                }
                emitProgress("error", 0, 0, 0);
                call.reject("DOWNLOAD_FAILED: " + e.getMessage(), e);
            } finally {
                if (conn != null) {
                    conn.disconnect();
                }
                isDownloading = false;
            }
        });
    }

    private HttpURLConnection openConnectionWithRedirects(String initialUrl) throws IOException {
        String currentUrl = initialUrl;
        for (int i = 0; i < MAX_REDIRECTS; i++) {
            URL url = new URL(currentUrl);
            if (!"https".equalsIgnoreCase(url.getProtocol())) {
                throw new IOException("Only HTTPS URLs are allowed for updates.");
            }
            HttpURLConnection conn = (HttpURLConnection) url.openConnection();
            conn.setInstanceFollowRedirects(false);
            conn.setConnectTimeout(CONNECT_TIMEOUT_MS);
            conn.setReadTimeout(READ_TIMEOUT_MS);
            conn.setRequestProperty("Accept", "application/octet-stream");
            conn.setRequestProperty("User-Agent", "DivOLashkar-AndroidUpdater/1.0");
            conn.connect();

            int code = conn.getResponseCode();
            if (code == HttpURLConnection.HTTP_MOVED_PERM
                    || code == HttpURLConnection.HTTP_MOVED_TEMP
                    || code == HttpURLConnection.HTTP_SEE_OTHER
                    || code == 307
                    || code == 308) {
                String location = conn.getHeaderField("Location");
                conn.disconnect();
                if (location == null || location.isEmpty()) {
                    throw new IOException("Redirect without Location header.");
                }
                currentUrl = new URL(url, location).toString();
                continue;
            }
            return conn;
        }
        throw new IOException("Too many redirects while downloading update.");
    }

    private void launchPackageInstaller(Context context, File apkFile) {
        String authority = context.getPackageName() + ".fileprovider";
        Uri apkUri = FileProvider.getUriForFile(context, authority, apkFile);

        Intent installIntent = new Intent(Intent.ACTION_VIEW);
        installIntent.setDataAndType(apkUri, "application/vnd.android.package-archive");
        installIntent.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
        installIntent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
        installIntent.addFlags(Intent.FLAG_ACTIVITY_CLEAR_TOP);
        context.startActivity(installIntent);
    }

    private void emitProgress(String status, int progress, long receivedBytes, long totalBytes) {
        JSObject payload = new JSObject();
        payload.put("status", status);
        payload.put("progress", progress);
        payload.put("receivedBytes", receivedBytes);
        payload.put("totalBytes", totalBytes);
        notifyListeners("downloadProgress", payload);
    }

    private boolean canInstallPackages(Context context) {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            return context.getPackageManager().canRequestPackageInstalls();
        }
        return true;
    }

    private String sanitizeFileName(String name) {
        if (name == null || name.trim().isEmpty()) {
            return "div-o-lashkar-update.apk";
        }
        String cleaned = name.replaceAll("[^a-zA-Z0-9._-]", "_");
        if (!cleaned.endsWith(".apk")) {
            cleaned = cleaned + ".apk";
        }
        return cleaned;
    }

    @SuppressWarnings("deprecation")
    private PackageInfo getPackageInfoCompat(PackageManager pm, String packageName)
            throws PackageManager.NameNotFoundException {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            return pm.getPackageInfo(packageName, PackageManager.PackageInfoFlags.of(0));
        }
        return pm.getPackageInfo(packageName, 0);
    }

    @SuppressWarnings("deprecation")
    private long getLegacyVersionCode(PackageInfo info) {
        return info.versionCode;
    }

    @Override
    protected void handleOnDestroy() {
        cancelled.set(true);
        executor.shutdownNow();
        super.handleOnDestroy();
    }
}
