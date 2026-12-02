import React from 'react';

export const BRAND_LOGO_URL = '/assets/aistudio/Colorful_Youpress_Gradient_Logo_46bc1a76.png';
export const BRAND_NAME = 'YouPress';

export interface BrandLogoProps {
  size?: 'xs' | 'sm' | 'md' | 'lg' | 'xl';
  className?: string;
  invertOnDark?: boolean;
}

const SIZE_CLASSES: Record<NonNullable<BrandLogoProps['size']>, string> = {
  xs: 'h-10',
  sm: 'h-12 sm:h-14',
  md: 'h-14 sm:h-16',
  lg: 'h-[72px] sm:h-20',
  xl: 'h-[88px] sm:h-24',
};

export const BrandLogo: React.FC<BrandLogoProps> = ({
  size = 'md',
  className = '',
  invertOnDark = true,
}) => {
  return (
    <span
      className={`inline-flex items-center shrink-0 select-none ${
        invertOnDark ? 'dark:bg-white dark:px-2 dark:py-0.5 dark:rounded-lg' : ''
      } ${className}`}
    >
      <img
        src={BRAND_LOGO_URL}
        alt={BRAND_NAME}
        className={`${SIZE_CLASSES[size]} w-auto object-contain block mix-blend-multiply dark:mix-blend-normal`}
        draggable={false}
      />
    </span>
  );
};
