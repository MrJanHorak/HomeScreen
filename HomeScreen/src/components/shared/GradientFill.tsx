import {useId} from 'react';
import {StyleSheet, View} from 'react-native';
import Svg, {Defs, LinearGradient, Rect, Stop} from 'react-native-svg';

/** A still two-color blend behind its siblings, from the top left to the bottom right. */
export default function GradientFill({from, to}: {from: string; to: string}) {
  const id = `fill-${useId().replace(/[^a-zA-Z0-9]/g, '')}`;
  return (
    <View pointerEvents='none' accessible={false} testID='gradient-fill' style={StyleSheet.absoluteFill}>
      <Svg width='100%' height='100%'>
        <Defs>
          <LinearGradient id={id} x1='0' y1='0' x2='1' y2='1'>
            <Stop offset='0' stopColor={from} />
            <Stop offset='1' stopColor={to} />
          </LinearGradient>
        </Defs>
        <Rect width='100%' height='100%' fill={`url(#${id})`} />
      </Svg>
    </View>
  );
}
