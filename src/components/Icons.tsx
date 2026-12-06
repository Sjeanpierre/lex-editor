import React from 'react';

export const BotGlyph: React.FC<{ size?: number; className?: string }> = ({
  size = 12,
  className,
}) => (
  <svg
    width={size}
    height={size}
    viewBox="0 0 16 16"
    fill="none"
    xmlns="http://www.w3.org/2000/svg"
    className={className}
    aria-hidden="true"
  >
    <path
      d="M8 1.75V4M5.5 2H10.5"
      stroke="currentColor"
      strokeWidth="1.25"
      strokeLinecap="round"
    />
    <rect
      x="2.5"
      y="4.25"
      width="11"
      height="8.5"
      rx="2.2"
      stroke="currentColor"
      strokeWidth="1.25"
    />
    <circle cx="6" cy="8.25" r="1" fill="currentColor" />
    <circle cx="10" cy="8.25" r="1" fill="currentColor" />
    <path
      d="M6 10.75H10"
      stroke="currentColor"
      strokeWidth="1.15"
      strokeLinecap="round"
    />
    <path
      d="M1.25 7.5V9.5M14.75 7.5V9.5"
      stroke="currentColor"
      strokeWidth="1.25"
      strokeLinecap="round"
    />
  </svg>
);

export const DocViewIcon: React.FC = () => (
  <svg width="14" height="14" viewBox="0 0 16 16" fill="none" aria-hidden="true">
    <rect x="3" y="2" width="10" height="12" rx="1.5" stroke="currentColor" strokeWidth="1.25" />
    <path
      d="M5.5 5.5H10.5M5.5 8H10.5M5.5 10.5H8.5"
      stroke="currentColor"
      strokeWidth="1.2"
      strokeLinecap="round"
    />
  </svg>
);

export const OutlineViewIcon: React.FC = () => (
  <svg width="14" height="14" viewBox="0 0 16 16" fill="none" aria-hidden="true">
    <path
      d="M3 4H13M5.5 8H13M5.5 12H11"
      stroke="currentColor"
      strokeWidth="1.3"
      strokeLinecap="round"
    />
    <circle cx="3.2" cy="8" r="0.9" fill="currentColor" />
    <circle cx="3.2" cy="12" r="0.9" fill="currentColor" />
  </svg>
);

export const CleanPreviewIcon: React.FC = () => (
  <svg width="14" height="14" viewBox="0 0 16 16" fill="none" aria-hidden="true">
    <path
      d="M1.8 8C3.2 5.1 5.4 3.75 8 3.75C10.6 3.75 12.8 5.1 14.2 8C12.8 10.9 10.6 12.25 8 12.25C5.4 12.25 3.2 10.9 1.8 8Z"
      stroke="currentColor"
      strokeWidth="1.25"
    />
    <circle cx="8" cy="8" r="1.8" stroke="currentColor" strokeWidth="1.25" />
  </svg>
);

export const LeftSidebarIcon: React.FC = () => (
  <svg width="14" height="14" viewBox="0 0 16 16" fill="none" aria-hidden="true">
    <rect x="2" y="2.5" width="12" height="11" rx="1.5" stroke="currentColor" strokeWidth="1.25" />
    <path d="M6 2.5V13.5" stroke="currentColor" strokeWidth="1.25" />
  </svg>
);

export const RightDrawerIcon: React.FC = () => (
  <svg width="14" height="14" viewBox="0 0 16 16" fill="none" aria-hidden="true">
    <rect x="2" y="2.5" width="12" height="11" rx="1.5" stroke="currentColor" strokeWidth="1.25" />
    <path d="M10 2.5V13.5" stroke="currentColor" strokeWidth="1.25" />
  </svg>
);

export const SettingsGearIcon: React.FC = () => (
  <svg width="14" height="14" viewBox="0 0 16 16" fill="none" aria-hidden="true">
    <circle cx="8" cy="8" r="2.2" stroke="currentColor" strokeWidth="1.25" />
    <path
      d="M8 2V3.3M8 12.7V14M2 8H3.3M12.7 8H14M3.75 3.75L4.7 4.7M11.3 11.3L12.25 12.25M12.25 3.75L11.3 4.7M4.7 11.3L3.75 12.25"
      stroke="currentColor"
      strokeWidth="1.25"
      strokeLinecap="round"
    />
  </svg>
);

export const FullscreenIcon: React.FC<{ active?: boolean }> = ({ active }) =>
  active ? (
    <svg width="14" height="14" viewBox="0 0 16 16" fill="none" aria-hidden="true">
      <path
        d="M5.5 2.5V5.5H2.5M10.5 2.5V5.5H13.5M5.5 13.5V10.5H2.5M10.5 13.5V10.5H13.5"
        stroke="currentColor"
        strokeWidth="1.25"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  ) : (
    <svg width="14" height="14" viewBox="0 0 16 16" fill="none" aria-hidden="true">
      <path
        d="M2.5 5.5V2.5H5.5M10.5 2.5H13.5V5.5M2.5 10.5V13.5H5.5M13.5 10.5V13.5H10.5"
        stroke="currentColor"
        strokeWidth="1.25"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
