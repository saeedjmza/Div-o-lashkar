/**
 * Copyright 2018 Google Inc. All Rights Reserved.
 * Licensed under the Apache License, Version 2.0 (the "License");
 * you may not use this file except in compliance with the License.
 * You may obtain a copy of the License at
 *     http://www.apache.org/licenses/LICENSE-2.0
 * Unless required by applicable law or agreed to in writing, software
 * distributed under the License is distributed on an "AS IS" BASIS,
 * WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
 * See the License for the specific language governing permissions and
 * limitations under the License.
 */

// If the loader is already loaded, just stop.
if (!self.define) {
  let registry = {};

  // Used for `eval` and `importScripts` where we can't get script URL by other means.
  // In both cases, it's safe to use a global var because those functions are synchronous.
  let nextDefineUri;

  const singleRequire = (uri, parentUri) => {
    uri = new URL(uri + ".js", parentUri).href;
    return registry[uri] || (
      
        new Promise(resolve => {
          if ("document" in self) {
            const script = document.createElement("script");
            script.src = uri;
            script.onload = resolve;
            document.head.appendChild(script);
          } else {
            nextDefineUri = uri;
            importScripts(uri);
            resolve();
          }
        })
      
      .then(() => {
        let promise = registry[uri];
        if (!promise) {
          throw new Error(`Module ${uri} didn’t register its module`);
        }
        return promise;
      })
    );
  };

  self.define = (depsNames, factory) => {
    const uri = nextDefineUri || ("document" in self ? document.currentScript.src : "") || location.href;
    if (registry[uri]) {
      // Module is already loading or loaded.
      return;
    }
    let exports = {};
    const require = depUri => singleRequire(depUri, uri);
    const specialDeps = {
      module: { uri },
      exports,
      require
    };
    registry[uri] = Promise.all(depsNames.map(
      depName => specialDeps[depName] || require(depName)
    )).then(deps => {
      factory(...deps);
      return exports;
    });
  };
}
define(['./workbox-7e5eb42b'], (function (workbox) { 'use strict';

  self.skipWaiting();
  workbox.clientsClaim();
  /**
   * The precacheAndRoute() method efficiently caches and responds to
   * requests for URLs in the manifest.
   * See https://goo.gl/S9QRab
   */
  workbox.precacheAndRoute([{
    "url": "pwa-maskable-512x512.png",
    "revision": "bea3adc0e9f4d262b4011a1479b4475e"
  }, {
    "url": "pwa-512x512.png",
    "revision": "3bb3fb16a450668a48c41e4741bc60d0"
  }, {
    "url": "pwa-192x192.png",
    "revision": "788b55760aca43edbde8f7c5e947f648"
  }, {
    "url": "index.html",
    "revision": "1dab8f0ee19a80cc069bed38328cfa0b"
  }, {
    "url": "icon.svg",
    "revision": "4240cf878422535ae351d644627a1f1f"
  }, {
    "url": "favicon.ico",
    "revision": "deba948f77efee6f67fd0f32319243f4"
  }, {
    "url": "apple-touch-icon.png",
    "revision": "7330e5fe6970fbb6fcafdbef305f02c7"
  }, {
    "url": "src/assets/images/div_lashkar_splash_1797417519076.jpg",
    "revision": "f9d0b88e0a931f29b3d610babcd1e00a"
  }, {
    "url": "src/assets/images/div_lashkar_logo_1797417518887.jpg",
    "revision": "44ba3c82bebdfeee15a44ed9ff799c67"
  }, {
    "url": "assets/workbox-window.prod.es5-Bd17z0YL.js",
    "revision": null
  }, {
    "url": "assets/vazirmatn-latin-ext-800-normal-HbVXW2Kv.woff",
    "revision": null
  }, {
    "url": "assets/vazirmatn-latin-ext-800-normal-BzH3Tiwu.woff2",
    "revision": null
  }, {
    "url": "assets/vazirmatn-latin-ext-700-normal-DMYLqBto.woff",
    "revision": null
  }, {
    "url": "assets/vazirmatn-latin-ext-700-normal-BfoXmNMx.woff2",
    "revision": null
  }, {
    "url": "assets/vazirmatn-latin-ext-600-normal-Di8rk35l.woff",
    "revision": null
  }, {
    "url": "assets/vazirmatn-latin-ext-600-normal-CyxCUfFz.woff2",
    "revision": null
  }, {
    "url": "assets/vazirmatn-latin-ext-500-normal-CgxvvVrG.woff2",
    "revision": null
  }, {
    "url": "assets/vazirmatn-latin-ext-500-normal-4XgegWYb.woff",
    "revision": null
  }, {
    "url": "assets/vazirmatn-latin-ext-400-normal-DPxMaNjI.woff",
    "revision": null
  }, {
    "url": "assets/vazirmatn-latin-ext-400-normal-BdGhO0lm.woff2",
    "revision": null
  }, {
    "url": "assets/vazirmatn-latin-800-normal-fM8Xz9cI.woff",
    "revision": null
  }, {
    "url": "assets/vazirmatn-latin-800-normal-e0EQwLmk.woff2",
    "revision": null
  }, {
    "url": "assets/vazirmatn-latin-700-normal-DrB0PBU6.woff",
    "revision": null
  }, {
    "url": "assets/vazirmatn-latin-700-normal-9BlbvDRV.woff2",
    "revision": null
  }, {
    "url": "assets/vazirmatn-latin-600-normal-D-zF-Oec.woff2",
    "revision": null
  }, {
    "url": "assets/vazirmatn-latin-600-normal-BxJiDPKT.woff",
    "revision": null
  }, {
    "url": "assets/vazirmatn-latin-500-normal-Bg_BALlD.woff",
    "revision": null
  }, {
    "url": "assets/vazirmatn-latin-500-normal-6zZzgpg4.woff2",
    "revision": null
  }, {
    "url": "assets/vazirmatn-latin-400-normal-GKyMcI03.woff",
    "revision": null
  }, {
    "url": "assets/vazirmatn-latin-400-normal-BT_DHTc7.woff2",
    "revision": null
  }, {
    "url": "assets/vazirmatn-arabic-800-normal-Bwnt96zj.woff2",
    "revision": null
  }, {
    "url": "assets/vazirmatn-arabic-800-normal-BH12s3-y.woff",
    "revision": null
  }, {
    "url": "assets/vazirmatn-arabic-700-normal-Dge_DOjm.woff2",
    "revision": null
  }, {
    "url": "assets/vazirmatn-arabic-700-normal-B5nPuCFv.woff",
    "revision": null
  }, {
    "url": "assets/vazirmatn-arabic-600-normal-CWYTfCgi.woff",
    "revision": null
  }, {
    "url": "assets/vazirmatn-arabic-600-normal-CPKvAnd1.woff2",
    "revision": null
  }, {
    "url": "assets/vazirmatn-arabic-500-normal-Dqq3-xo3.woff",
    "revision": null
  }, {
    "url": "assets/vazirmatn-arabic-500-normal-C_lbnnKa.woff2",
    "revision": null
  }, {
    "url": "assets/vazirmatn-arabic-400-normal-DMZFCm7K.woff2",
    "revision": null
  }, {
    "url": "assets/vazirmatn-arabic-400-normal-C4W5XURk.woff",
    "revision": null
  }, {
    "url": "assets/index-lMeoERuB.js",
    "revision": null
  }, {
    "url": "assets/index-BGztPPuG.css",
    "revision": null
  }, {
    "url": "assets/div_lashkar_splash_1797417519076-BpZuEJpq.jpg",
    "revision": null
  }, {
    "url": "assets/amiri-latin-ext-700-normal-Ck-lxu84.woff",
    "revision": null
  }, {
    "url": "assets/amiri-latin-ext-700-normal-ByFuOT8o.woff2",
    "revision": null
  }, {
    "url": "assets/amiri-latin-700-normal-DIjoEGk6.woff2",
    "revision": null
  }, {
    "url": "assets/amiri-latin-700-normal-BH9dHmOv.woff",
    "revision": null
  }, {
    "url": "assets/amiri-arabic-700-normal-dUd6sHq-.woff",
    "revision": null
  }, {
    "url": "assets/amiri-arabic-700-normal-D8FrblyB.woff2",
    "revision": null
  }, {
    "url": "assets/aistudio/yakh2_b0990b84.jpg",
    "revision": null
  }, {
    "url": "assets/aistudio/unnamed_b3a00bbd.webp",
    "revision": null
  }, {
    "url": "assets/aistudio/images__6__913b0e56.jpeg",
    "revision": null
  }, {
    "url": "assets/aistudio/images__5__f7d16af4.jpeg",
    "revision": null
  }, {
    "url": "assets/aistudio/images__4__3ed7f1d8.jpeg",
    "revision": null
  }, {
    "url": "assets/aistudio/cvmPiQ3wPxdpACVLtXDqi7lWWWzq6SWXwOcXu32j.jpeg_800X800X70_f46a8d05.jpeg",
    "revision": null
  }, {
    "url": "assets/aistudio/_____-______2d88c633.jpg",
    "revision": null
  }, {
    "url": "assets/aistudio/52852bb937ec4fb29557cbf26d4419f8_f6a4c239.png",
    "revision": null
  }, {
    "url": "apple-touch-icon.png",
    "revision": "7330e5fe6970fbb6fcafdbef305f02c7"
  }, {
    "url": "favicon.ico",
    "revision": "deba948f77efee6f67fd0f32319243f4"
  }, {
    "url": "icon.svg",
    "revision": "4240cf878422535ae351d644627a1f1f"
  }, {
    "url": "pwa-192x192.png",
    "revision": "788b55760aca43edbde8f7c5e947f648"
  }, {
    "url": "pwa-512x512.png",
    "revision": "3bb3fb16a450668a48c41e4741bc60d0"
  }, {
    "url": "pwa-maskable-512x512.png",
    "revision": "bea3adc0e9f4d262b4011a1479b4475e"
  }, {
    "url": "manifest.webmanifest",
    "revision": "405b49f898e88de68793ddcb3ace5a70"
  }], {});
  workbox.cleanupOutdatedCaches();
  workbox.registerRoute(new workbox.NavigationRoute(workbox.createHandlerBoundToURL("/index.html")));

}));
