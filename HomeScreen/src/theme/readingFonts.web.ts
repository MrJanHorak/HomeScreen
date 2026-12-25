import dyslexic from '../../assets/fonts/OpenDyslexic-Regular.otf';
import dyslexicBold from '../../assets/fonts/OpenDyslexic-Bold.otf';
import nunito from '../../assets/fonts/Nunito-Regular.ttf';
import nunitoBold from '../../assets/fonts/Nunito-Bold.ttf';
import lora from '../../assets/fonts/Lora-Regular.ttf';
import loraBold from '../../assets/fonts/Lora-Bold.ttf';
import grotesk from '../../assets/fonts/SpaceGrotesk-Regular.ttf';
import groteskBold from '../../assets/fonts/SpaceGrotesk-Bold.ttf';
import fredoka from '../../assets/fonts/Fredoka-Regular.ttf';
import fredokaBold from '../../assets/fonts/Fredoka-Bold.ttf';

export const readingFonts: Record<string, Record<string, string | number>> = {
  OpenDyslexic: {OpenDyslexic: dyslexic, OpenDyslexicBold: dyslexicBold},
  Nunito: {Nunito: nunito, NunitoBold: nunitoBold},
  Lora: {Lora: lora, LoraBold: loraBold},
  SpaceGrotesk: {SpaceGrotesk: grotesk, SpaceGroteskBold: groteskBold},
  Fredoka: {Fredoka: fredoka, FredokaBold: fredokaBold},
};
