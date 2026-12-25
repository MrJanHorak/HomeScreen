import { CurrentDateTime } from './useCurrentDateTime';

type HourType = CurrentDateTime['currentHour'];

export function useGreeting(currentHour: HourType) {
  let timeOfDay = 'night';
  let greeting = 'Good night';

  if (currentHour >= 5 && currentHour < 12) {
    timeOfDay = 'morning';
    greeting = 'Good morning';
  } else if (currentHour >= 12 && currentHour < 17) {
    timeOfDay = 'afternoon';
    greeting = 'Good afternoon';
  } else if (currentHour >= 17 && currentHour < 22) {
    timeOfDay = 'evening';
    greeting = 'Good evening';
  }

  return { greeting, timeOfDay };
}
