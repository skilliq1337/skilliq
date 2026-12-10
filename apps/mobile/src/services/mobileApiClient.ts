import {
  calculateWatchedPercentage,
  canCompleteLesson,
  parseSemver,
  type WatchedInterval,
} from '../../../../packages/shared-core/src/index.ts';
import { validateMobileApiBaseUrl } from '../config/firebaseMobileConfig.ts';

export interface MobileLearningSyncPayload {
  userId: string;
  courseId: string;
  lessonId: string;
  lastPositionSeconds: number;
  watchedSeconds: number;
  watchedPercent: number;
  updatedAt: string;
}

export class MobileBackendClient {
  private readonly apiBaseUrl: string;

  constructor(rawApiBaseUrl: string) {
    this.apiBaseUrl = validateMobileApiBaseUrl(rawApiBaseUrl);
  }

  async syncLessonPosition(
    firebaseIdToken: string,
    payload: MobileLearningSyncPayload
  ): Promise<{ ok: boolean }> {
    const response = await fetch(`${this.apiBaseUrl}/api/learning/sync-progress`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${firebaseIdToken}`,
        'X-SKILLIQ-Client': 'skilliq-mobile',
      },
      body: JSON.stringify(payload),
    });
    if (!response.ok) {
      throw new Error(`Mobile sync failed with status ${response.status}`);
    }
    return (await response.json()) as { ok: boolean };
  }

  evaluateLocalCompletionEligibility(
    watchedIntervals: WatchedInterval[],
    durationSeconds: number,
    requiredThresholdPercent: number
  ): boolean {
    const pct = calculateWatchedPercentage(watchedIntervals, durationSeconds);
    return canCompleteLesson(pct, requiredThresholdPercent) && Boolean(parseSemver('1.0.0'));
  }
}
