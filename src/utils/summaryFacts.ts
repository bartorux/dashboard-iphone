import { PSEDataPoint } from '../types';
import {
  CallPeriodRange,
  CallPeriodRisk,
  callPeriodRanges,
  isEligibleHour,
  isWorkingDay,
  upcoming,
  worstRisk,
} from './callPeriod';
import {
  COMPASS_WORD,
  CompassHour,
  CompassRange,
  compassRanges,
} from './compass';
import { spokenDay, weekdayOf } from './dateHelpers';
import { visibleBusinessDates } from './dayWindow';
import { exchangePlanned } from './exchangePlan';
import { DEFAULT_RED_THRESHOLD } from './constants';
import { Standing, marginDistribution, standingFor } from './history';
import { describeDrivers, explainHour, generationNorms } from './generationNorm';

/**
 * What the forecast log has to say about one day.
 *
 * The two findings are kept apart because they belong to different days. Drift
 * describes the day the text is already about; NOT SETTLED describes a day
 * hovering at the boundary — and a day that keeps crossing zero is by
 * definition close to it, which is exactly the day that is never the gravest.
 * Measured over four days of runs: in all 32 moments where a day had not
 * settled, it was the gravest day in NONE of them, so a note printed only for
 * the leading day could never appear at all. It never did.
 */
export interface ForecastNote {
  text: string;
  /** True for "has not settled", false for a direction of drift. */
  unsettled: boolean;
}

export interface DayFacts {
  /** PSE's own label for the day, "YYYY-MM-DD". */
  businessDate: string;
  /** Short Polish weekday, e.g. "pon.". */
  weekday: string;
  /**
   * How to say the day out loud without it meaning two others.
   *
   * A bare weekday name only works inside the current week, and this window
   * spans five WORKING days — so from midweek it reaches over the weekend. The
   * card published "W poniedziałek o 20:00" about a day six days out and it was
   * read as today. Settled in code, so the model copies a name rather than
   * choosing one.
   */
  spokenName: string;
  workingDay: boolean;
  /** Blocks still ahead on this day. Zero means the day is spent. */
  hoursAhead: number;
  worstMargin: number | null;
  worstHour: string | null;
  /** When that hour ends — "17:00" for "16:00", so a text may write the span. */
  worstHourEnd: string | null;
  averageMargin: number | null;
  risk: CallPeriodRisk;
  ranges: CallPeriodRange[];
  /** Hours ahead sitting below their own 30-day typical band. */
  belowTypical: number;
  /**
   * Hours ahead sitting above it. Counted too, because reporting only the
   * downside describes a day with an unusually large cushion as thoroughly
   * ordinary — the same asymmetry already fixed once in the history chart.
   */
  aboveTypical: number;
  /**
   * Hours where the reserve still covers what is required, but only just.
   *
   * There is no call period here — that needs the reserve to fall *below* the
   * requirement — yet the alert panel will be showing an alarm for the very same
   * hour, and a card flatly reporting "no grounds" next to it reads as a
   * contradiction. Reported as a fact so the summary can say "close" in words,
   * without inventing a risk level the regulations do not have.
   */
  nearThreshold: number;
  /**
   * Hour of the tightest of those, or null when there are none.
   *
   * Separate from `worstHour`, which is the lowest margin of the whole day and
   * may fall at night or carry a deficit — hours this count deliberately
   * excludes, so naming one of them alongside it pointed at the wrong time.
   */
  nearestHour: string | null;
  /**
   * What made the day's hardest hour hard, in words — or null when nothing in
   * the mix stands out and there is therefore nothing to explain.
   *
   * The clause is finished here rather than in the prompt, like every other
   * conclusion on this path: the model is given the comparison, never the two
   * numbers to compare.
   */
  drivers: string | null;
  /**
   * Where the day's hardest hour sits against the same hour over 30 days.
   *
   * Separate from `belowTypical`/`aboveTypical`, which count hours across the
   * whole day and say nothing about the one hour being discussed. Without it the
   * middle line had exactly one fact to work with and came back as a
   * transcription of it; this is the second, genuinely different thing that can
   * be said about the same hour — that being the tightest hour of the week does
   * not by itself make it unusual.
   */
  worstStanding: Standing;
  /**
   * Which way this day's forecast has been moving, in words — or null when it
   * has not really moved, or when the log is too shallow to say.
   *
   * The earliest warning the app can give. A call period is declared eight hours
   * ahead, so a forecast sliding the wrong way precedes it by more than a day —
   * and the margin on the card only ever says where the forecast stands, never
   * which way it is going.
   *
   * Carries one of TWO findings, never both: which way the day is drifting, or
   * that it has not settled at all. Named for the note rather than for movement
   * because a day crossing back and forth is precisely the case where drift is
   * the wrong thing to report — a median of windows would call it a calm slide.
   */
  forecastNote: string | null;
  /**
   * The official Kompas Energetyczny PSE signal for this day, as ranges of the
   * flagged levels only.
   *
   * Empty means one of two things and deliberately does not distinguish them:
   * the day carries no flag, or PSE has not published the day at all (only
   * today and — after about 16:35 — tomorrow are ever published). Both are the
   * absence of a signal, and neither is something to report.
   *
   * Entirely separate from `risk` and `ranges`. Those say whether a call period
   * may be declared; this is the operator asking consumers to hold back. Same
   * operator, two independent things — see the instruction, which forbids
   * joining them.
   */
  compass: CompassRange[];
  /**
   * True when PSE has not yet cleared the day-ahead exchange plan for this
   * day — see `exchangePlanned` in exchangePlan.ts. Until it clears, the
   * reserve figures above are computed WITHOUT the cross-border import that
   * typically covers much of the evening gap, so a narrow or negative margin
   * on such a day is not yet the settled picture: the plan usually lands the
   * day before, around 13:00, and can move the margin by several gigawatts in
   * one write. Kept separate from `risk`/`ranges`, which describe what the
   * regulation allows given the figures AS THEY STAND — this only says the
   * figures themselves are still provisional.
   */
  exchangeMissing: boolean;
  /**
   * True for a day two or more calendar days ahead in Warsaw, whose required
   * level is still PSE's planning figure.
   *
   * Measured on the archive (22.09.2026): in every one of 24 days from 31.08
   * to 23.09 the required level of hours 7–21 dropped in the first reading
   * after midnight at the start of D−1, by 376 to 1071 MW (median 813). A
   * margin two days out is therefore computed against a requirement that has
   * so far always come down — together with the missing exchange, the reason
   * the card warned about days that were quiet by their own deadline. Clock-
   * based where the exchange is data-based, because nothing in the figure
   * itself marks it as provisional.
   */
  requiredProvisional: boolean;
}

const warsawDate = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'Europe/Warsaw',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
});

/** Whole calendar days from `now`'s Warsaw date to `businessDate`. */
function warsawDaysAhead(businessDate: string, now: Date): number {
  const today = warsawDate.format(now);
  return Math.round(
    (Date.parse(`${businessDate}T00:00:00Z`) - Date.parse(`${today}T00:00:00Z`)) / 86_400_000
  );
}

/**
 * How thin a positive margin has to be to count as close. Uses the app's own
 * default alarm threshold so both readings come from one figure.
 *
 * The generator runs on a schedule for everybody, so it cannot see any one
 * person's saved thresholds — this is deliberately the default, not a setting.
 */
export const NEAR_THRESHOLD_MW = DEFAULT_RED_THRESHOLD;

function countStanding(
  margins: Array<{ point: PSEDataPoint; margin: number }>,
  distribution: Map<string, ReturnType<typeof marginDistribution>[number]>,
  wanted: 'below' | 'above'
): number {
  return margins.filter(
    (entry) =>
      standingFor(entry.margin, distribution.get(entry.point.hourLabel)) ===
      wanted
  ).length;
}

function marginOf(point: PSEDataPoint): number | null {
  if (point.reserve === null || point.required === null) return null;
  return point.reserve - point.required;
}

/**
 * Facts for the days still ahead, computed here so the language model receives
 * conclusions rather than data. Nothing it returns carries a number, so nothing
 * it returns can be wrong about one.
 *
 * Days are taken from the data's own `businessDate` rather than from the clock:
 * that is PSE's label for the day and no local timezone can shift it. A day with
 * no hours left simply does not appear.
 */
export function buildFacts(
  allData: PSEDataPoint[],
  history: PSEDataPoint[],
  now: Date,
  /**
   * Which days to describe. Defaults to exactly the days the tabs offer.
   *
   * It used to be a count, and the first N days chronologically are not the same
   * set: with a five-working-day strip that silently pulled in the weekend the
   * tabs step over, so the summary would discuss a Saturday nobody could open.
   */
  days: string[] = visibleBusinessDates(now),
  /**
   * How each day's forecast has been moving, already phrased.
   *
   * Passed in rather than read here: the log lives on disk beside the scheduled
   * job, and nothing in the browser has it or needs it. An empty map is the
   * normal state everywhere except that job.
   */
  forecastNotes: Map<string, ForecastNote> = new Map(),
  /**
   * The Kompas Energetyczny hours PSE published, keyed by business date.
   *
   * Passed in for the same reason as the notes above: this comes from a second
   * endpoint the browser has no reason to call, so an empty map is the normal
   * state everywhere except the scheduled job. Every day then reports no signal,
   * which is exactly what it reported before this layer existed.
   */
  compass: Map<string, CompassHour[]> = new Map()
): DayFacts[] {
  const ahead = upcoming(allData, now);

  const byDay = new Map<string, PSEDataPoint[]>();
  for (const point of ahead) {
    const bucket = byDay.get(point.businessDate);
    if (bucket) bucket.push(point);
    else byDay.set(point.businessDate, [point]);
  }

  /*
   * Like compared with like: a working day against working days, a day off
   * against days off.
   *
   * Both bands used to be built from all thirty days at once, grouped by hour of
   * day alone. Measured on live data, that drags the 08:00 demand norm down by
   * 657 MW — weekend mornings are far quieter than weekday ones — against a
   * significance threshold of 300 MW. An ordinary Tuesday morning therefore came
   * out as "zapotrzebowanie powyżej normy", and the card blamed demand for an
   * hour where demand was doing nothing unusual.
   *
   * The margin band is less distorted, because the required reserve falls at the
   * weekend too and the subtraction cancels most of it — but still enough to
   * move 7.6% of the typical/below/above verdicts.
   *
   * Not narrowed to the same weekday: thirty days hold about four Mondays, and
   * four samples cannot carry a 10th and 90th percentile. Working days leave 22.
   */
  const byType = (working: boolean) =>
    history.filter((point) => isWorkingDay(point.businessDate) === working);

  const distributions = {
    true: new Map(
      marginDistribution(byType(true)).map((hour) => [hour.hourLabel, hour])
    ),
    false: new Map(
      marginDistribution(byType(false)).map((hour) => [hour.hourLabel, hour])
    ),
  };

  // Empty unless the caller fetched history with the mix — the browser does not,
  // and nothing here needs it to. Then every lookup misses and no day carries a
  // cause, which is the same as before this existed.
  const normsByType = {
    true: generationNorms(byType(true)),
    false: generationNorms(byType(false)),
  };

  const built = [...byDay.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .filter(([businessDate]) => days.includes(businessDate))
    .map(([businessDate, points]) => {
      const margins = points
        .map((point) => ({ point, margin: marginOf(point) }))
        .filter(
          (entry): entry is { point: PSEDataPoint; margin: number } =>
            entry.margin !== null
        );

      const worst = margins.reduce<{ point: PSEDataPoint; margin: number } | null>(
        (lowest, entry) =>
          lowest === null || entry.margin < lowest.margin ? entry : lowest,
        null
      );

      const ranges = callPeriodRanges(points, now);
      const risk = worstRisk(ranges, points, now);

      const workingDay = isWorkingDay(businessDate);
      const distribution = distributions[`${workingDay}`];
      const norms = normsByType[`${workingDay}`];

      // Hours that keep a positive margin but only just — and only those the
      // rules could apply to, so a night hour never turns up in a sentence
      // about working-day risk.
      const near = margins.filter(
        (entry) =>
          isEligibleHour(entry.point) &&
          entry.margin >= 0 &&
          entry.margin < NEAR_THRESHOLD_MW
      );

      return {
        businessDate,
        weekday: weekdayOf(businessDate),
        spokenName: spokenDay(businessDate, now),
        workingDay,
        hoursAhead: points.length,
        worstMargin: worst?.margin ?? null,
        worstHour: worst?.point.hourLabel ?? null,
        worstHourEnd: worst?.point.endLabel ?? null,
        averageMargin:
          margins.length > 0
            ? Math.round(
                margins.reduce((sum, entry) => sum + entry.margin, 0) /
                  margins.length
              )
            : null,
        risk,
        ranges,
        belowTypical: countStanding(margins, distribution, 'below'),
        aboveTypical: countStanding(margins, distribution, 'above'),
        nearThreshold: near.length,
        nearestHour:
          near.length > 0
            ? near.reduce((tightest, entry) =>
                entry.margin < tightest.margin ? entry : tightest
              ).point.hourLabel
            : null,
        // Worked out for the hour the facts actually name, and for no other. The
        // reason a day gets a hard hour is only interesting where there is a
        // hard hour; computing it everywhere would put a cause under days that
        // have no effect to explain.
        drivers: worst
          ? describeDrivers(
              explainHour(worst.point, norms.get(worst.point.hourLabel)),
              // On a day the regulation has nothing to say about, the 30-day
              // standing printed beneath already carries the "but".
              risk !== 'none'
            )
          : null,
        worstStanding: worst
          ? standingFor(worst.margin, distribution.get(worst.point.hourLabel))
          : 'unknown',
        forecastNote: forecastNotes.get(businessDate)?.text ?? null,
        // Cut to the hours still ahead by `compassRanges` itself, on the same
        // philosophy as `upcoming`: a flag on an hour that has passed is not
        // something anyone can still act on.
        compass: compassRanges(compass.get(businessDate) ?? [], now),
        exchangeMissing: !exchangePlanned(points),
        requiredProvisional: warsawDaysAhead(businessDate, now) >= 2,
      };
    });

  /*
   * At most ONE day keeps its note, and which one is the whole fix.
   *
   * A day that has not settled wins outright, wherever it falls: it is the day
   * where the answer is genuinely open, while the gravest day is merely bad and
   * already plain. Failing that, the drift note belongs to the day the text is
   * about, as before — the render used to enforce that by printing only the
   * leading day's, which silently discarded every note about any other day.
   */
  const nieustalona = built.find(
    (day) => forecastNotes.get(day.businessDate)?.unsettled
  );
  const zNotatka = nieustalona ?? leadingDay(built);

  for (const day of built) {
    if (day !== zNotatka) day.forecastNote = null;
  }

  return built;
}

/**
 * Names the legal state, not a level of alarm.
 *
 * "High" and "moderate" were labels of mine and said nothing about what the
 * regulation actually provides for. What it provides for is when the operator
 * may REFRAIN from declaring: the surplus over grid demand staying at or above
 * 1100 MW, and the operator seeing no threat to covering demand — both together.
 * Below 1100 the first condition fails, so the grounds for refraining fall away
 * and a call period should follow. "Should", not "must": the rule governs when
 * declaring may be skipped rather than imposing the reverse obligation outright.
 *
 * The user's own alert thresholds are a separate, earlier layer — they say
 * something might be coming, not that anything is owed.
 */
/*
 * Both states open the same way, because the possibility IS the same.
 *
 * "PRZYWOŁANIE POWINNO ZOSTAĆ OGŁOSZONE" said something the regulation never
 * says. The rule governs when the operator MAY SKIP a declaration — surplus at
 * or above 1100 MW and no threat seen — and below the threshold that permission
 * simply falls away. Nothing obliges anyone to declare. So the card was
 * forecasting somebody else's decision, and worse, a decision it can never check:
 * PSE publishes no announcements through any machine interface, which is the
 * documented reason this app leaves the test call period alone entirely.
 *
 * For a reader who plans shifts against this, an unverifiable prediction is the
 * worst kind of claim. Said eleven times in seventy-two texts before it was
 * caught by the person reading them.
 *
 * "Ma prawo nie ogłaszać" went too, for a different fault: a double negative
 * that has to be read twice to be understood once, and that sounds reassuring
 * about an hour where the reserve does not in fact cover what is required.
 *
 * Said the way the people who read this speak. They run the electrical side of a
 * plant; they are not capacity-market specialists, and the question they open the
 * app with is whether they can be told to cut load.
 *
 * So the difference is put in ordinary words — the operator may declare, and
 * whether he has a choice about it — with the threshold as a figure rather than
 * as a legal basis. "Bez przepisowego odstępstwa" was precise and told the reader
 * nothing; the model then coined "z zachowaniem odstępstwa" out of it, which is
 * the officialese this instruction forbids everywhere else.
 *
 * Two earlier attempts and why they failed. "Przywołanie powinno zostać
 * ogłoszone" forecast a decision nobody here can see, on days that have gone by
 * without one. "Nie ma podstawy, by tego nie robić" read as badly as it sounds —
 * and could not become "przepis nie pozwala pominąć", which would mean the rule
 * FORBIDS skipping, that is, obliges declaring. It does not.
 */
const RISK_WORD: Record<CallPeriodRisk, string> = {
  high:
    'OPERATOR MOŻE OGŁOSIĆ PRZYWOŁANIE. Nadwyżka w systemie jest poniżej ' +
    '1100 MW — poniżej poziomu, który pozwalał operatorowi przywołanie ' +
    'pominąć',
  // Named by what it does, not by a label. Handed "wartość regulacyjna", the
  // model coined "próg regulacyjny" — a term the regulation does not use and
  // which a reader can easily take for the required reserve, the one
  // distinction this whole card rests on.
  moderate:
    'OPERATOR MOŻE OGŁOSIĆ PRZYWOŁANIE, ale nie musi — nadwyżka w systemie ' +
    'trzyma się powyżej 1100 MW i to ona daje mu wybór. Rezerwa nie pokrywa ' +
    'wymaganego poziomu. Co operator zrobi, nie wiadomo',
  none: 'nic nie zapowiada przywołania',
  unknown: 'brakuje odczytów, żeby to ocenić',
};

/**
 * The state of hours the eight-hour notice has already ruled out.
 *
 * Until prompt 58 these hours were described with RISK_WORD like any other, so
 * the headline said "operator może ogłosić przywołanie" while the line under it
 * said it was too late. Measured on 4122 published texts (22.10-23.12.2026):
 * 292 of them, on 44 days, promised a possibility that no longer existed.
 *
 * One wording for both risks. Whether the surplus holds above 1100 MW decides
 * if the operator may refrain, and once nothing can be declared there is
 * nothing left to refrain from. The ranges still carry the difference.
 *
 * It does not say there will be no call period: one may have been declared
 * earlier, and nothing this app reads would show it.
 */
const TOO_LATE_WORD =
  'NA OGŁOSZENIE PRZYWOŁANIA JEST JUŻ ZA PÓŹNO, choć rezerwa nie pokrywa ' +
  'wymaganego poziomu';

/** The same states in a few words, for places where the full clause will not fit. */
const RISK_SHORT: Record<CallPeriodRisk, string> = {
  high: 'operator może ogłosić przywołanie, a nadwyżka jest poniżej 1100 MW',
  moderate: 'operator może ogłosić przywołanie, ale nie musi',
  none: 'nic nie zapowiada przywołania',
  unknown: 'brakuje odczytów, żeby to ocenić',
};

/*
 * The bare condition, for the hour ranges.
 *
 * A day carries up to five ranges and each used to repeat the whole state
 * clause, so one prompt handed the same 150-character sentence five times over
 * — the v27 mechanism exactly, and reintroduced by my own rewrite: the clause
 * these ranges repeat used to be six words, and lengthening it into plain
 * Polish made the repetition expensive without anyone noticing.
 *
 * Measured on 63 accepted texts before this: the model copied the range clause
 * verbatim 28 times. The full sentence now appears once per state per day, up
 * with the day, and the ranges say only which of the two applies.
 */
const RISK_TAG: Record<CallPeriodRisk, string> = {
  high: 'nadwyżka poniżej 1100 MW',
  moderate: 'nadwyżka powyżej 1100 MW, operator ma wybór',
  none: 'nic nie zapowiada przywołania',
  unknown: 'brakuje odczytów',
};

/** The tag for a range out of reach: the surplus, and no "operator ma wybór". */
const TOO_LATE_TAG: Record<CallPeriodRange['risk'], string> = {
  high: 'nadwyżka poniżej 1100 MW',
  moderate: 'nadwyżka powyżej 1100 MW',
};

const round = (value: number) => `${value > 0 ? '+' : ''}${Math.round(value)} MW`;

/**
 * A canonical string of everything the summary is actually about, used to decide
 * whether the text needs rewriting at all.
 *
 * Deliberately excludes `hoursAhead` and the average: both shift every single
 * hour as the day is consumed, so keying on them would mean the assessment never
 * looked unchanged and the model ran every hour regardless — which was the whole
 * thing this was meant to avoid. The worst margin is rounded for the same reason,
 * so a forecast nudged by a few megawatts does not count as news.
 *
 * Stored whole rather than hashed: it is short, and an exact comparison cannot
 * collide the way a hash can, where a collision would silently skip an update.
 */
export function assessmentKey(facts: DayFacts[]): string {
  const days = facts
    .map((day) =>
      [
        day.businessDate,
        day.workingDay ? 'R' : 'W',
        day.risk,
        day.worstMargin === null ? '-' : Math.round(day.worstMargin / 100) * 100,
        day.worstHour ?? '-',
        day.nearThreshold,
        day.belowTypical,
        reportsAbove(day) ? day.aboveTypical : '-',
        // The "!" marks hours past their notice. Without it a text written
        // while a declaration could still arrive stood unchanged after it
        // no longer could.
        day.ranges
          .map(
            (range) =>
              `${range.risk}:${range.from}-${range.to}${range.announceable ? '' : '!'}`
          )
          .join(','),
        /*
         * The Kompas signal travels with the fingerprint, or the card publishes
         * a conclusion the facts no longer support.
         *
         * Everything else in this line describes the reserve. A flag can appear,
         * move or lapse while the margin does not shift a megawatt — PSE
         * publishes tomorrow's compass around 16:35, hours after the forecast
         * settles — and without this member the stored text would stand
         * unchanged with the signal missing from it, or still in it after it had
         * gone. This exact omission has been caught twice on this card for other
         * layers (the cause, and the gate); it is not a hypothetical.
         */
        day.compass.map((range) => `K${range.level}:${range.from}-${range.to}`).join(','),
        /*
         * Whether the exchange plan has cleared travels with the fingerprint
         * too — it is a line in the rendered facts (below), and the plan can
         * land while nothing else about the day moves, mid-afternoon on D−1.
         * Without this the stored text would stand after the plan arrived and
         * keep warning about a deficit the reserve no longer carries.
         */
        day.exchangeMissing ? 'X' : '-',
        // Same reasoning: the required level comes down at midnight on D−1,
        // and the line about it has to leave the text when it does.
        day.requiredProvisional ? 'P' : '-',
      ].join('|')
    )
    .join(';');

  /*
   * The cause travels with the fingerprint, or a corrected cause never reaches
   * the card.
   *
   * Everything above describes what the facts were before the cause layer
   * existed: margin, hour, verdict, ranges, band counts. So when only the reason
   * changed — because the mix shifted while the margin held, or because we
   * corrected how it is computed — the stored text stayed, and the card went on
   * publishing an explanation the code no longer produced. That is not
   * hypothetical: after the 30-day audit the card still read "zapotrzebowanie
   * wzrośnie wyraźnie powyżej normy" while the facts had come to say
   * "zapotrzebowanie typowe", a word the code can no longer even emit.
   *
   * Only the leading day's, and only once. The other days' causes never reach
   * the text, so fingerprinting them would rewrite the summary over sentences
   * nobody would have read. Against its own band a driver stands out in about
   * one hour in four, so most runs carry "nic nie odstaje" here and the key
   * stays as still as it was.
   */
  /*
   * Fingerprints what the model actually receives, not everything computed.
   *
   * The cause is suppressed on a day that is moving — see renderFacts — so
   * including it here regardless would call the model again over a line it never
   * sees, and get back the same text. The fingerprint exists to skip exactly
   * that.
   */
  const lead = leadingDay(facts);
  const notatka = facts.find((day) => day.forecastNote)?.forecastNote ?? null;
  const widocznaPrzyczyna = lead && !notatka ? lead.drivers : null;
  const cause = lead
    ? `${widocznaPrzyczyna ?? '-'}/${lead.worstStanding}/${notatka ?? '-'}`
    : '-';

  return `${days}#${cause}`;
}

/**
 * The single most notable thing, worked out here rather than left to the model.
 *
 * Asked to pick it out of the facts itself, the model got the day wrong roughly
 * every other run — reporting a Tuesday evening as "today". Choosing which day
 * matters is reasoning, and reasoning belongs in code; the model is left with
 * wording, which is all it is reliable at.
 */
/** A day still open to a declaration — somewhere in it, the notice period holds. */
function stillAnnounceable(day: DayFacts): boolean {
  return day.ranges.some((range) => range.announceable);
}

/**
 * The verdict a day carries into the text: that of its hours still in reach, or
 * of the whole day once none are. A morning below 1100 MW that has lapsed says
 * nothing about an evening that has not.
 */
function speakingRisk(day: DayFacts): CallPeriodRisk {
  const open = day.ranges.filter((range) => range.announceable);
  if (open.length === 0) return day.risk;
  return open.some((range) => range.risk === 'high') ? 'high' : 'moderate';
}

/** The gravest verdict among a set of days, if any of them carries one. */
function gravest(days: DayFacts[]): DayFacts | undefined {
  return (
    days.find((day) => speakingRisk(day) === 'high') ??
    days.find((day) => speakingRisk(day) === 'moderate')
  );
}

/**
 * Whether the count of hours above their typical band is worth handing over.
 *
 * Not on a day with a deficit. The count names no hours, so the model attached
 * it to the only ones it had been given: "Dziś między 13:00 a 14:00 rezerwa
 * rośnie powyżej typowego zakresu" (23.12.2026, 08:45), about an hour the
 * reserve did not cover.
 */
function reportsAbove(day: DayFacts): boolean {
  return day.aboveTypical > 0 && day.ranges.length === 0;
}

/**
 * Ranges as one phrase. Up to two are named; more would not fit a headline, so
 * they become the span with its hardest hour.
 *
 * The first alone is what this used to say, and on 23.12.2026 that left out
 * 16:00-17:00, the hour with the largest deficit of the day.
 */
function hoursPhrase(ranges: CallPeriodRange[], worstHour: string | null): string {
  if (ranges.length <= 2) {
    return ranges.map((range) => `${range.from}-${range.to}`).join(' i ');
  }
  const hardest = ranges.some(
    (range) => worstHour !== null && range.from <= worstHour && worstHour < range.to
  );
  return (
    `${ranges[0].from}-${ranges[ranges.length - 1].to} z przerwami` +
    (hardest ? ` (najtrudniej o ${worstHour})` : '')
  );
}

/**
 * The one day the summary is really about.
 *
 * Shared with `keyPoint` so the text cannot lead with one day while the cause
 * beneath it explains another. The order is the same: what is still open and
 * grave, then a narrow margin, and failing both the tightest day in the window —
 * on a calm week that last one is the only day with anything to say about it.
 *
 * Exactly one day is chosen, and that is the point. Handing every day its own
 * cause is how the middle line came back four times today as a list.
 */
export function leadingDay(facts: DayFacts[]): DayFacts | null {
  const risky = gravest(facts.filter(stillAnnounceable)) ?? gravest(facts);
  if (risky) return risky;

  const near = facts.find((day) => day.nearThreshold > 0);
  if (near) return near;

  const measured = facts.filter((day) => day.worstMargin !== null);
  if (measured.length === 0) return null;

  return measured.reduce((tightest, day) =>
    (day.worstMargin as number) < (tightest.worstMargin as number) ? day : tightest
  );
}

export function keyPoint(facts: DayFacts[]): string {
  /*
   * What can still change comes first.
   *
   * Picking purely by severity led the summary with a Monday evening whose
   * notice period had already lapsed — the next sentence said as much — while a
   * Wednesday the operator could still act on waited until the last line. For
   * someone asking whether they are about to be called, that is backwards: the
   * settled matter on top, the open one at the bottom.
   *
   * Severity still decides among the days that remain open, and a day whose
   * window has closed can still lead when no other qualifies. It never
   * disappears either way — the facts carry every day, so the model can mention
   * it regardless.
   */
  const worst = gravest(facts.filter(stillAnnounceable)) ?? gravest(facts);

  if (worst) {
    const open = worst.ranges.filter((range) => range.announceable);

    if (open.length === 0) {
      return (
        `NAJWAŻNIEJSZE: ${worst.spokenName} w godzinach ` +
        `${hoursPhrase(worst.ranges, worst.worstHour)} rezerwa nie pokrywa ` +
        `wymaganego poziomu, ale na ogłoszenie przywołania jest już za późno`
      );
    }

    // Matched to the verdict, not simply the earliest. Ranges come back in
    // chronological order, so a day carrying a milder range in the morning and
    // the worst one in the evening announced the evening's verdict over the
    // morning's hours — the right label bolted to the wrong time.
    const risk = speakingRisk(worst);
    const matching = open.filter((range) => range.risk === risk);

    return (
      `NAJWAŻNIEJSZE: ${worst.spokenName} w godzinach ` +
      `${hoursPhrase(matching, worst.worstHour)} ${RISK_SHORT[risk]}`
    );
  }

  /*
   * A day nobody can vouch for outranks a narrow margin, and outranks silence
   * altogether. "W żadnym z dni nie ma podstaw" used to be said flatly here even
   * when one of the days carried no readings at all — the most reassuring
   * sentence in the app, about a day it had never seen.
   */
  const unknown = facts.filter((day) => day.risk === 'unknown');
  if (unknown.length > 0) {
    const dni = unknown
      .map((day) => day.spokenName)
      .join(', ');
    // "na", not "dla": the day names are now spoken forms, and "dla jutro" is
    // not Polish. "na jutro", "na czwartek", "na poniedziałek 17 sierpnia" all
    // take the same case and read correctly.
    return `NAJWAŻNIEJSZE: na ${dni} brakuje odczytów, więc nie wiadomo, czy przywołanie wchodzi w grę`;
  }

  const near = facts.find((day) => day.nearThreshold > 0);
  if (near && near.nearestHour) {
    // `worstHour` is the lowest margin of the whole day, which may fall at night
    // or carry a deficit — neither of which this sentence is about. The hour
    // named is the tightest among those it actually covers.
    return (
      `NAJWAŻNIEJSZE: w żadnym z dni nic nie zapowiada przywołania, ale ` +
      `${near.spokenName} o ${near.nearestHour} margines ` +
      `jest wąski, choć wciąż dodatni`
    );
  }

  return 'NAJWAŻNIEJSZE: w żadnym z dni nic nie zapowiada przywołania';
}

/**
 * The facts as a dozen or so lines of text. Deliberately not the PSE JSON: the
 * raw payload is both far larger and full of fields the assessment already
 * accounts for, so sending it would cost tokens to say less.
 */
export function renderFacts(facts: DayFacts[], days: number): string {
  if (facts.length === 0) return 'Brak danych o pozostałych godzinach.';

  const lines: string[] = [keyPoint(facts), ''];
  const lead = leadingDay(facts);

  /*
   * Every day the same, and `keyPoint` has already said so for the whole window.
   * Only then is the per-day verdict pure repetition; a single 'unknown' day
   * makes each line carry something again, so the collapse is off.
   */
  const allClear = facts.every((day) => day.risk === 'none');

  for (const day of facts) {
    /*
     * The spoken name alone. The ISO date used to head every block for our own
     * convenience, and the model copied it into the answer — "W środę 2026-08-20
     * nadwyżka spadła poniżej progu" — where the rule against invented figures
     * refused it. Over four days that was ELEVEN of nineteen refusals, the single
     * largest cause, and the first two occurrences four days earlier had looked
     * like a curiosity.
     *
     * Nothing here needed it: the spoken name already identifies the day, and it
     * is the form the reader should see anyway.
     */
    lines.push(
      `${day.spokenName} (${day.workingDay ? 'roboczy' : 'wolny'}), ` +
        `godzin pozostało: ${day.hoursAhead}`
    );

    /*
     * Whether this day's hardest hour is worth putting in front of the model at
     * all. Read twice below — for the hour and for its cause — so it is decided
     * once here rather than kept in step in two places.
     *
     * The leading day always qualifies, even on a calm week. The rule this
     * relaxes was written when EVERY day handed over an hour and the middle line
     * came back as a list of four; one hour, on the one day the text is about,
     * is not a list — and on a quiet week it is the only concrete thing there is
     * to say.
     */
    const isLead = lead?.businessDate === day.businessDate;
    const worthNaming = day.risk !== 'none' || day.nearThreshold > 0 || isLead;

    if (day.worstMargin !== null) {
      /*
       * The hour is named only when it means something.
       *
       * On a day with no grounds and no narrow margin, the lowest hour is not a
       * hard hour — at +1821 MW the whole day is comfortable and singling one
       * out invites the reader to look at nothing. That was harmless while the
       * summary covered three days. At five it stopped being harmless: every
       * day handed the model an hour, and the DALEJ line came back as a list of
       * four of them, each one copied straight from these lines.
       *
       * Removing the temptation rather than forbidding it, which is what worked
       * when the model kept reaching for words this prompt had shown it.
       */
      lines.push(
        `  najniższy margines ${round(day.worstMargin)}` +
          (worthNaming ? ` o ${day.worstHour}` : '') +
          (day.averageMargin !== null ? `, średni margines ${round(day.averageMargin)}` : '')
      );
    }

    /*
     * Printed before the state verdict, on purpose: the reserve figures the
     * verdict below is computed from are the ones this line just qualified,
     * so the model reads the caveat before it reads the number it caveats.
     *
     * No figure and no direction of its own: "kilka gigawatów w obie strony".
     * The validator refuses any megawatt/gigawatt quantity the model might
     * copy back out — and the owner's point stands: the plan so far has been
     * import, but an export day would move the reserve DOWN, so "understated"
     * is a guess, not a fact.
     */
    if (day.exchangeMissing) {
      lines.push(
        '  saldo wymiany na tę dobę nie jest jeszcze zaplanowane — rezerwa jest ' +
          'podana bez importu i eksportu i może się zmienić o kilka gigawatów ' +
          'w obie strony, gdy plan dojdzie dzień wcześniej około 13:00'
      );
    }

    /*
     * Directional where the exchange line is not, because the measurement is:
     * the required level came down in every day on record, never up. Still no
     * figure — the validator refuses one — and no corrected margin: how far it
     * drops varies by the hour, and a computed "real" margin would be a
     * forecast of PSE's own planning.
     */
    if (day.requiredProvisional) {
      lines.push(
        '  wymagany poziom jest jeszcze wstępny — dotąd zawsze obniżał się w nocy ' +
          'przed dniem poprzednim, więc margines jest na razie zaniżony'
      );
    }

    /*
     * Said once for the window, or once per day — never both.
     *
     * On a calm week this line was identical five times over, and `keyPoint`
     * said the same thing a sixth time at the top. Opening the middle line of
     * the answer while that was true produced exactly what the material invited:
     * the model wrote "nie ma podstaw do przywołania" in TREŚĆ and again in
     * DALEJ, and never reached the one line that carried something new.
     *
     * Counted before removing it: the phrase reached the model seven times, the
     * cause once. This is the same fix that worked four times today — take away
     * what is being copied instead of forbidding the copy.
     */
    if (!allClear) {
      const open = day.ranges.filter((range) => range.announceable);
      const closed = day.ranges.length > open.length;
      const risk = speakingRisk(day);

      lines.push(`  stan: ${closed && open.length === 0 ? TOO_LATE_WORD : RISK_WORD[risk]}`);
      // A day whose ranges are not all in the day's own state needs the other
      // state spelled out too — but once, not once per range. Without this the
      // milder state would reach the model only as a tag, with nothing saying
      // what it means.
      const inne = [...new Set(open.map((range) => range.risk))].filter(
        (other) => other !== risk
      );
      for (const other of inne) lines.push(`  w części godzin: ${RISK_WORD[other]}`);
      if (closed && open.length > 0) lines.push(`  w części godzin: ${TOO_LATE_WORD}`);
    }

    /*
     * The cause, for the leading day and no other.
     *
     * Restricted to one day on purpose. Every day's mix deviates from its own
     * norm somehow, so offering all five would hand the model five causes and
     * invite it to recite them — the failure this prompt has already been fixed
     * for four times. One cause, attached to the day the text is already about,
     * cannot become a list.
     */
    /*
     * The cause steps aside when the day is moving.
     *
     * Both lines standing together got welded into one claim: "prognoza tej doby
     * pogarsza się Z POWODU fotowoltaiki poniżej normy". That is not true and
     * the data cannot support it — the movement is a drift between successive
     * forecasts over a day and a half, while the cause is a level in the current
     * one measured against a 30-day band for that hour. A change and a level.
     *
     * The instruction already forbids joining facts that merely stand next to
     * each other, and the ban did not hold. It never does: five times over two
     * days the answer was to take the material away rather than to forbid what
     * the model does with it. Movement wins because it is the only thing on this
     * card that precedes the announcement; the cause only ever describes where
     * things stand.
     */
    // Withheld whenever ANY day carries a note, not merely when this one does.
    // The middle line has one job, and a cause standing beside a day that has
    // not settled would give it two.
    if (isLead && day.drivers && !facts.some((other) => other.forecastNote)) {
      lines.push(`    dlaczego akurat ta godzina: ${day.drivers}`);

      /*
       * The second thing worth saying about the same hour, and the one that
       * stops the middle line being a transcription of the first: tightest of
       * the week and entirely ordinary for the time of day are both true at
       * once, and only the pair of them describes the evening honestly.
       *
       * Anchored on the hour by name, and worded without saying "godzina" twice.
       * The line used to read "sama ta godzina wypada w typowym zakresie dla tej
       * godziny…" — my own repetition, duly copied — and worse, the model
       * attached "sama ta godzina" to a three-hour range it had just named. The
       * standing is computed for ONE hour, so the facts now say which.
       */
      const STANDING_WORD: Record<Standing, string | null> = {
        below: `niższy niż zwykle o tej porze`,
        typical: `typowy jak na tę porę`,
        above: `wyższy niż zwykle o tej porze`,
        unknown: null,
      };
      const standing = STANDING_WORD[day.worstStanding];
      if (standing && day.worstHour) {
        lines.push(
          `    margines o ${day.worstHour} jest ${standing}, na tle ostatnich ${days} dni`
        );
      }

    }

    /*
     * Which way it is heading, for the leading day and no other.
     *
     * Same discipline as the cause: one day, one line. Several days' worth of
     * movement would be a list, and a list is what the middle line of the answer
     * came back as, four times, whenever one was offered.
     *
     * Outside the cause block, not inside it. Nested there — where it started —
     * a leading day with a sliding forecast but an unremarkable mix would have
     * said nothing about the slide, and that is the case this whole layer exists
     * for. A mutation caught it; the fixture happened to carry both.
     */
    // Not gated on the leading day any more. Exactly one day carries a note by
    // construction, and restricting the print to the gravest day discarded every
    // note about any other — which, for a day that has not settled, is every
    // note there is.
    if (day.forecastNote) lines.push(`    ${day.forecastNote}`);

    // On its own line, and labelled. Sharing a line with the state clause, the
    // model read the two as cause and effect and wrote that the surplus holding
    // above the threshold was why a declaration might still come — exactly
    // backwards, since that is the reason one might not.
    //
    // Said plainly, without the "window" figure of speech this used to carry:
    // the model shortened it to "the window stays open" and dropped the only
    // part that explained what the window was.
    /*
     * Said as a plain quantity, because the comparative form kept coming back
     * inverted. "Zostało więcej czasu, niż wynosi wymagane ośmiogodzinne
     * wyprzedzenie" was rendered as "upłynęło wystarczająco dużo czasu" — the
     * exact opposite, since elapsed time is what CLOSES the window — or as
     * "upłynęło mniej czasu niż wymagane wyprzedzenie", which has no reference
     * point and means nothing. Eleven of the twenty-four texts carrying this
     * sentence got it backwards or emptied it.
     *
     * The hours are spelled out, which the instruction has always allowed for
     * counts of hours and the validator does not refuse.
     */
    const WINDOW_WORD = {
      true: 'ogłoszenie może jeszcze nadejść — do tych godzin zostało jeszcze ponad osiem godzin',
      false: 'na ogłoszenie jest już za późno — do tych godzin zostało mniej niż osiem godzin',
    } as const;
    // Once for the day when every range agrees, which is the usual case — five
    // identical copies of this line was the second thing the prompt handed over
    // five times. Only a day split across the eight-hour mark still says it per
    // range, because there the ranges genuinely differ.
    const okna = new Set(day.ranges.map((range) => range.announceable));
    const jednolite = okna.size === 1;

    for (const range of day.ranges) {
      lines.push(
        `    ${range.from}-${range.to} (${range.hours} godz.): ` +
          (range.announceable ? RISK_TAG : TOO_LATE_TAG)[range.risk]
      );
      if (!jednolite) lines.push(`      ${WINDOW_WORD[`${range.announceable}`]}`);
    }
    if (jednolite && day.ranges.length > 0) {
      lines.push(`    ${WINDOW_WORD[`${day.ranges[0].announceable}`]}`);
    }

    if (day.nearThreshold > 0) {
      // Spelled out as OTHER hours. Left unscoped, this read as a denial of the
      // headline: one sentence said the reserve would not cover what is
      // required, the next that it does — both true, of different hours.
      //
      // No figure for the threshold on purpose: given one, the model wrote it
      // out in words and slipped straight past the ban on numbers.
      lines.push(
        `    OSOBNO — poza powyższym zakresem tego dnia jest ` +
          `${day.nearThreshold} godz. z wąskim, ale DODATNIM marginesem: ` +
          `rezerwa pokrywa wymagany poziom i nic tam nie zapowiada przywołania`
      );
    }

    if (day.belowTypical > 0) {
      lines.push(
        `  margines poniżej typowego zakresu z ostatnich ${days} dni: ${day.belowTypical} godz.`
      );
    }
    if (reportsAbove(day)) {
      lines.push(
        `  margines powyżej typowego zakresu z ostatnich ${days} dni: ${day.aboveTypical} godz.`
      );
    }

    /*
     * The operator's own signal to consumers, printed LAST and outside the
     * `allClear` collapse.
     *
     * Outside it because the collapse exists to stop one repeated verdict being
     * handed over five times, and this is the opposite case: a flag on an
     * otherwise quiet day is the only news there is, and suppressing it there
     * would silence it exactly when it carries the most. The two are unrelated
     * anyway — the collapse is about the call period, this is not.
     *
     * Last in the block so it does not sit against the state clause. Lines that
     * merely stand next to each other get welded into cause and effect — the
     * lesson of the drivers line, and of the surplus clause before it — and the
     * one welding this layer must never suffer is a flag read as a call period
     * being announced.
     *
     * A label and its hours, never a finished sentence: handed a phrasing, the
     * model copies it, measured at 59 of 72 texts on this card. And no line at
     * all for levels 0 and 1 — "the compass says normal" is news about nothing.
     */
    if (day.compass.length > 0) {
      const sygnaly = day.compass
        .map((range) => `${COMPASS_WORD[range.level]} ${range.from}-${range.to}`)
        .join(', ');
      lines.push(`  Kompas Energetyczny PSE na tę dobę: ${sygnaly}`);
    }
  }

  return lines.join('\n');
}

/**
 * Every hour the facts actually state, and therefore every hour the model is
 * allowed to write back.
 *
 * Lifted out of `scripts/summary.ts`, where it was an inline loop over the
 * worst hour and the call-period ranges, so that a new kind of hour cannot be
 * added to the facts without this being the place it is added to. That is not
 * tidiness: the validator refuses any clock time it has not been given, so a
 * fact printing an hour this set omits deadlocks the card outright — the prompt
 * hands over an hour, the instruction asks for it by name, and every answer
 * naming it is then thrown away. The text freezes with a warning and nothing on
 * the card explains why.
 *
 * The Kompas ranges are here for exactly that reason. Their hours come from a
 * different endpoint and need never coincide with a call-period range; on a
 * calm day they are the only hours in the facts at all.
 */
export function allowedHoursFor(facts: DayFacts[]): Set<string> {
  const hours = new Set<string>();

  for (const day of facts) {
    if (day.worstHour) hours.add(day.worstHour);
    // Its end too: told "o 17:00", the model writes "między 17:00 a 18:00".
    // Twelve of thirteen refusals for "an hour outside the facts" in 72 hours
    // were exactly that.
    if (day.worstHourEnd) hours.add(day.worstHourEnd);
    // `keyPoint` names this one on a calm week, and it need not be the worst.
    if (day.nearestHour) hours.add(day.nearestHour);
    for (const range of day.ranges) {
      hours.add(range.from);
      hours.add(range.to);
    }
    for (const range of day.compass) {
      hours.add(range.from);
      hours.add(range.to);
    }
    // The one clock time the exchange-caveat line names — the hour the
    // day-ahead plan usually clears by. Fixed, like the 1100 MW threshold:
    // the facts hand it to the model themselves, on every day that carries
    // the caveat, so a model that repeats it must not be refused for it.
    if (day.exchangeMissing) hours.add('13:00');
  }

  return hours;
}
