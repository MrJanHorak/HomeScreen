import {useWindowDimensions} from 'react-native';
/** Browsers never use the TV's compact layout by themselves; at 960×540 this draws what a TV draws. */
export default function useCompactTVLayout(): boolean {return useWindowDimensions().height < 700;}
