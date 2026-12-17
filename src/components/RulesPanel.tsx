import React from 'react';

export const RulesPanel: React.FC = () => {
  return (
    <aside className="bg-[#FAF6EE] border border-stone-900/12 rounded-2xl p-5 sm:p-6 text-stone-800">
      <div className="pb-3.5 border-b border-stone-900/10">
        <h2 className="font-display-fa text-2xl font-bold text-stone-900">
          راهنمای قوانین بازی
        </h2>
        <p className="mt-1 text-xs text-stone-600">
          دستورالعمل کامل چیدمان، حرکت مهره‌ها و شرایط پیروزی
        </p>
      </div>

      <div className="divide-y divide-stone-900/10 text-sm leading-7">
        <div className="py-3.5">
          <h3 className="font-bold text-stone-900 mb-1">۱. چیدمان آغازین و نوبت اول</h3>
          <p className="text-stone-700">
            ۲۵ مهره «لشکر» در ۵ پشته ۵تایی در ردیف اول (بالا) و ۳ مهره «دیو» در ردیف دوم روبه‌روی آن‌ها قرار می‌گیرند. بازی همیشه با نوبت بازیکن «لشکر» آغاز می‌شود.
          </p>
        </div>

        <div className="py-3.5">
          <h3 className="font-bold text-amber-900 mb-1">۲. حرکت مهره‌های لشکر</h3>
          <p className="text-stone-700">
            در هر نوبت از یکی از پشته‌ها یا نقاط، دقیقاً <strong className="font-semibold text-stone-900">یک مهره</strong> برداشته و به یک نقطه مجاور متصل و <strong className="font-semibold text-stone-900">خالی</strong> (افقی، عمودی یا مورب دارای خط) منتقل کنید. به‌جز در چیدمان شروع بازی، در هیچ نقطه‌ای دو مهره نمی‌تواند کنار هم قرار بگیرد.
          </p>
        </div>

        <div className="py-3.5">
          <h3 className="font-bold text-red-900 mb-1">۳. حرکت و شکار دیوها</h3>
          <p className="text-stone-700">
            هر دیو در نوبت خود می‌تواند یک خانه به نقطه مجاور خالی حرکت کند، یا از روی یک نقطه مجاور دارای لشکر به خانه خالی بلافاصله بعد از آن (در همان راستای خط) بپرد و <strong className="font-semibold text-stone-900">یک مهره</strong> از آن پشته را بزند.
          </p>
        </div>

        <div className="py-3.5">
          <h3 className="font-bold text-stone-900 mb-1">۴. شرایط پیروزی</h3>
          <ul className="space-y-1.5 text-stone-700">
            <li>
              <strong className="text-amber-900">برد لشکر:</strong> هر ۳ دیو کاملاً محاصره شوند و هیچ حرکت یا پرش مجازی نداشته باشند.
            </li>
            <li>
              <strong className="text-red-900">برد دیو:</strong> تعداد کل مهره‌های لشکر به کمتر از ۱۰ مهره برسد و دیگر توان محاصره دیوها را نداشته باشند.
            </li>
          </ul>
        </div>

        <div className="pt-3.5 text-xs text-stone-600 flex items-center justify-between">
          <span>توسعه‌دهنده:</span>
          <span className="font-semibold text-stone-900">سعید جمالی زواره</span>
        </div>
      </div>
    </aside>
  );
};
