import useTVClock from '../../../hooks/useTVClock';
import { useRegion } from '../../../context/RegionContext';
import { formatClock } from '../../../helpers/regionFormat';

export interface CurrentDateTime {
  rawDate: Date;
  formattedTime: string;
  formattedDate: string;
  currentHour: number;
}

export function useCurrentDateTime(): CurrentDateTime {
  const currentTime = new Date(useTVClock());
  const { format } = useRegion();

  const formattedDate: string = currentTime.toLocaleDateString('en-US', {
    weekday: 'long',
    month: 'long',
    day: 'numeric',
    year: 'numeric',
  });

  const formattedTime: string = formatClock(currentTime, format.hour12);

  return {
    rawDate: currentTime,
    formattedTime: formattedTime,
    formattedDate: formattedDate,
    currentHour: currentTime.getHours(),
  };
}
