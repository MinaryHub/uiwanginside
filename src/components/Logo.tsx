import Image from "next/image";

/**
 * 의왕 인사이드 브랜드 로고.
 *
 * 밝은 모드·다크 모드 어디서나 선명하게 보이도록 원형 화이트 배지 안에 로고 이미지를 배치한다.
 */
export default function Logo({
  size = 28,
  className,
}: {
  size?: number;
  className?: string;
}) {
  return (
    <span
      className={`inline-flex shrink-0 items-center justify-center overflow-hidden rounded-full bg-white p-[2px] shadow-[0_1px_2px_rgba(15,23,42,0.12)] ring-1 ring-black/5 dark:ring-white/15 ${className ?? ""}`}
      style={{ width: size, height: size }}
    >
      <Image
        src="/logo.png"
        alt="의왕 인사이드"
        width={size}
        height={size}
        unoptimized
        priority
        className="h-full w-full object-contain"
      />
    </span>
  );
}
