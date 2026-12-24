import type { ReactElement, ReactNode } from 'react';
import type { StyleProp, ViewStyle } from 'react-native';

export function AdsProvider(props: { children?: ReactNode }): ReactElement;
export function useAds(): {
  ready: boolean;
  privacyOptionsRequired: boolean;
  showPrivacyOptions: () => Promise<void>;
};
export function AdBanner(props: {
  placement?: 'anchored' | 'inline';
  style?: StyleProp<ViewStyle>;
}): ReactElement | null;
export function useInterstitial(): (next?: () => void) => void;
export function useRewarded(onReward: (reward: { type: string; amount: number }) => void): {
  available: boolean;
  show: () => void;
  retry: () => void;
};
