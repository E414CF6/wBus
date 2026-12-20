import Link from "next/link";
import type {Metadata} from "next";

export const metadata: Metadata = {
    title: "페이지를 찾을 수 없습니다",
};

export default function NotFound() {
    return (
        <main
            className="min-h-dvh w-full flex items-center justify-center p-6 bg-slate-50 dark:bg-[#090d16] text-slate-900 dark:text-slate-100">
            <div
                className="max-w-md w-full rounded-3xl border border-slate-200 dark:border-white/10 bg-white dark:bg-slate-900/80 p-6 sm:p-8 shadow-xl text-center space-y-4">
                <p className="text-4xl font-black tracking-tight text-blue-600 dark:text-blue-400">404</p>
                <div className="space-y-1.5">
                    <h1 className="text-lg font-black tracking-tight">페이지를 찾을 수 없습니다</h1>
                    <p className="text-sm text-slate-600 dark:text-slate-400">
                        요청하신 주소가 변경되었거나 존재하지 않습니다.
                    </p>
                </div>
                <div className="pt-2">
                    <Link
                        href="/"
                        className="inline-flex items-center justify-center px-5 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-sm font-bold transition-colors"
                    >
                        지도로 돌아가기
                    </Link>
                </div>
            </div>
        </main>
    );
}
