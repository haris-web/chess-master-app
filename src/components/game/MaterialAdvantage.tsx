import { memo } from 'react';

import { AppText } from '@/components/common/AppText';

/** "+N" for the side that is ahead in material; renders nothing when level or behind. */
function MaterialAdvantageComponent({ value }: { value: number }) {
  if (value <= 0) return null;
  return (
    <AppText
      variant="label"
      tone="muted"
      accessibilityLabel={`Ahead by ${value} ${value === 1 ? 'point' : 'points'} of material`}
      testID="material-advantage"
    >
      +{value}
    </AppText>
  );
}

export const MaterialAdvantage = memo(MaterialAdvantageComponent);
