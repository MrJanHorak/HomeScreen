import type {ImageSourcePropType} from 'react-native';
import nightSky from '../../assets/media/jonatan-pie-h8nxGssjQXs-unsplash.jpg';
import veilNebula from '../../assets/media/heic1520a.jpg';
import twinJetNebula from '../../assets/media/heic1518a.jpg';

export const DEFAULT_BACKGROUND: ImageSourcePropType = nightSky;

/** ESA/Hubble images (CC BY 4.0) must keep this exact credit, readable, on the picture itself. */
export const BUILT_IN_PHOTOS: {source: ImageSourcePropType; credit: string}[] = [
  {source: nightSky, credit: 'Photo: Jonatan Pie on Unsplash'},
  {source: veilNebula, credit: 'Veil Nebula. Credit: NASA, ESA, Hubble Heritage Team. CC BY 4.0'},
  {source: twinJetNebula, credit: 'Twin Jet Nebula. Credit: ESA/Hubble & NASA, Acknowledgement: Judy Schmidt. CC BY 4.0'},
];
