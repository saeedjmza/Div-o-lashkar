import React, { useState } from 'react';
import { ExternalLink } from 'lucide-react';

interface GalleryItem {
  src: string;
  title: string;
  caption: string;
  featured?: boolean;
  portrait?: boolean;
}

const ZAVAREH_GALLERY: GalleryItem[] = [
  {
    src: '/assets/aistudio/52852bb937ec4fb29557cbf26d4419f8_f6a4c239.png',
    title: 'چشم‌انداز بافت خشتی زواره',
    caption: 'نمای کلی از سقف‌های گنبدی، بادگیرها و بافت تاریخی شهر کویری زواره',
    featured: true,
  },
  {
    src: '/assets/aistudio/_____-______2d88c633.jpg',
    title: 'عمارت هشت‌بهشت زواره',
    caption: 'حوض هشت‌پر فیروزه‌ای و طاق‌نماهای زیبای عمارت هشت‌بهشت زواره',
  },
  {
    src: '/assets/aistudio/unnamed_b3a00bbd.webp',
    title: 'مسجد جامع چهارایوانی زواره',
    caption: 'نخستین مسجد چهارایوانی ایران از دوره سلجوقی با ایوان‌های آجری باشکوه',
  },
  {
    src: '/assets/aistudio/images__5__f7d16af4.jpeg',
    title: 'حسینیه بزرگ زواره',
    caption: 'شبستان با طاق‌های آجری، ستون‌های استوانه‌ای و غرفه‌های دوطبقه حسینیه بزرگ زواره',
  },
  {
    src: '/assets/aistudio/images__6__913b0e56.jpeg',
    title: 'منار تاریخی زواره',
    caption: 'منار آجری دوره سلجوقی با کتیبه کوفی و مقرنس‌کاری سرمنار',
    portrait: true,
  },
  {
    src: '/assets/aistudio/yakh2_b0990b84.jpg',
    title: 'یخچال تاریخی زواره',
    caption: 'گنبد پله‌ای خشتی و دیوار سایه‌بان یخچال کهن زواره',
  },
  {
    src: '/assets/aistudio/images__4__3ed7f1d8.jpeg',
    title: 'گچ‌بری‌های اسلیمی سلجوقی',
    caption: 'تزئینات ظریف گچ‌بری بر طاق‌های آجری بناهای کهن شهر زواره',
  },
];

export const AboutZavarehPanel: React.FC = () => {
  const [failedImages, setFailedImages] = useState<Record<number, boolean>>({});

  return (
    <div className="bg-[#FAF6EE] border border-stone-900/12 rounded-2xl p-5 sm:p-6 text-stone-800 space-y-5">
      <div className="pb-3.5 border-b border-stone-900/10">
        <h2 className="font-display-fa text-2xl font-bold text-stone-900">
          شهر تاریخی زواره و ریشه بازی دیو و لشکر
        </h2>
        <p className="mt-1 text-xs text-stone-600">
          آشنایی با تاریخ، بناهای شاخص و فرهنگ بازی‌های بومی زواره
        </p>
      </div>

      <div className="space-y-3 text-sm leading-7 text-stone-700">
        <p>
          <strong className="font-semibold text-stone-900">زواره</strong> از کهن‌ترین شهرهای حاشیه کویر در استان اصفهان (شهرستان اردستان) است که با بافت خشتی یکپارچه و بناهای برجسته‌ای همچون <strong className="font-semibold text-stone-900">مسجد جامع چهارایوانی</strong> (نخستین مسجد چهارایوانی ایران)، <strong className="font-semibold text-stone-900">منار تاریخی زواره</strong>، <strong className="font-semibold text-stone-900">عمارت هشت‌بهشت</strong>، <strong className="font-semibold text-stone-900">حسینیه بزرگ</strong> و <strong className="font-semibold text-stone-900">یخچال تاریخی خشتی</strong>، یکی از گنجینه‌های معماری کویری ایران به شمار می‌رود.
        </p>
        <p>
          بازی فکری <strong className="font-semibold text-stone-900">«دیو و لشکر»</strong> یکی از بازی‌های بومی و اصیل زواره است که در گذشته بر روی تخته یا زمین و با سنگ‌ریزه‌هایی ساده در شب‌نشینی‌ها اجرا می‌شد. تقابل ۳ مهره قدرتمند (دیو) در برابر ۲۵ مهره هماهنگ (لشکر) نمادی از غلبه تدبیر و همکاری جمعی بر نیروی پراکنده در فرهنگ مردم این شهر است.
        </p>
      </div>

      {/* Zavareh Architectural Gallery */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
        {ZAVAREH_GALLERY.map((item, idx) => (
          <figure
            key={item.src}
            className={`rounded-xl overflow-hidden border border-stone-900/12 bg-white/75 ${
              item.featured ? 'sm:col-span-2' : ''
            }`}
          >
            <div
              className={`w-full overflow-hidden ${
                item.featured
                  ? 'aspect-[16/9] bg-stone-200'
                  : item.portrait
                  ? 'aspect-[4/3] bg-[#ebe1ce]'
                  : 'aspect-[4/3] bg-stone-200'
              }`}
            >
              {!failedImages[idx] ? (
                <img
                  src={item.src}
                  alt={item.title}
                  referrerPolicy="no-referrer"
                  onError={() => setFailedImages((prev) => ({ ...prev, [idx]: true }))}
                  className={`w-full h-full ${item.portrait ? 'object-contain' : 'object-cover'}`}
                />
              ) : (
                <div className="w-full h-full flex items-center justify-center bg-gradient-to-br from-amber-100 to-teal-100 text-stone-600 text-xs p-3 text-center">
                  {item.title}
                </div>
              )}
            </div>
            <figcaption className="p-3">
              <div className="font-bold text-xs sm:text-sm text-stone-900">{item.title}</div>
              <div className="mt-0.5 text-[11px] sm:text-xs leading-5 text-stone-600">
                {item.caption}
              </div>
            </figcaption>
          </figure>
        ))}
      </div>

      {/* More Information Link */}
      <div className="pt-4 border-t border-stone-900/10 text-xs sm:text-sm">
        <div className="font-bold text-stone-900 mb-1.5">اطلاعات بیشتر:</div>
        <a
          href="https://shahrdari-zavareh.ir/showPage.aspx?id=2016688510"
          target="_blank"
          rel="noopener noreferrer"
          dir="ltr"
          className="inline-flex items-center gap-1.5 text-teal-800 hover:text-teal-950 underline underline-offset-4 break-all font-medium"
        >
          <span>https://shahrdari-zavareh.ir/showPage.aspx?id=2016688510</span>
          <ExternalLink className="w-3.5 h-3.5 shrink-0" />
        </a>
      </div>
    </div>
  );
};
