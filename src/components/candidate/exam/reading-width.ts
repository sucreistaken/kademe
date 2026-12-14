/*
 * How a Teil reading page and the ads page use a wide computer screen (user 2026-12-14: "we have lots of room, use it").
 * The content has no max-width: it fills the window between side gutters that line up with the bars. Class strings are
 * kept whole here so Tailwind sees them; the one rule that depends on a count is a function so it can be tested.
 */

/** Side gutters of the reading page: 24px, 32px from 1600px. */
export const READING_GUTTER = "px-4 sm:px-6 min-[1600px]:px-8";

/** The text pane takes about 55 % of the width, the question pane about 45 %. */
export const READING_COLUMNS = "grid-cols-[minmax(0,55fr)_minmax(0,45fr)]";

/**
 * Headings to texts: the text pane 60 %, the heading list 40 % (user 2026-12-15: "40'a 60", first read the other way
 * round and corrected the same day). A long heading wraps in its row instead of being cut.
 */
export const READING_COLUMNS_HEADINGS = "grid-cols-[minmax(0,60fr)_minmax(0,40fr)]";

/** From this window width the text pane may lay several text cards in two columns. */
export const TEXT_TWO_COLUMNS_MIN = 1500;
/** From this window width short-statement question cards (true/false, yes/no) come in two columns. */
export const STATEMENTS_TWO_COLUMNS_MIN = 1600;

/**
 * The classes of the box that holds the text cards of the pane. One card keeps the pane's whole width; from
 * TEXT_TWO_COLUMNS_MIN several cards stand in two columns, each at most about 70 characters wide.
 */
export function textCardsClass(cardCount: number): string {
  return cardCount > 1 ? "grid grid-cols-1 gap-3 min-[1500px]:grid-cols-[repeat(2,minmax(0,70ch))]" : "";
}

/**
 * Two-column lists inside the question pane, switched on by data attributes of the question lists (ItemView TFNG
 * statements, MatchingView heading list) so no other page is touched.
 */
export const QUESTION_LIST_COLUMNS =
  "min-[1600px]:[&_[data-tfng-list]]:grid min-[1600px]:[&_[data-tfng-list]]:grid-cols-2 min-[1500px]:[&_[data-card-list]]:grid min-[1500px]:[&_[data-card-list]]:grid-cols-2";

/** The ads grid: 3 columns from the container's width, 4 from a 1500px window. */
export const ADS_GRID_COLUMNS = "grid grid-cols-1 gap-3 @min-[30rem]:grid-cols-2 @min-[46rem]:grid-cols-3 min-[1500px]:@min-[46rem]:grid-cols-4";

/**
 * Letters answered in their own card head (true/false statements that each name a card, statement-cards.ts): the text
 * pane has the page's width, so the letters stand two by two from a 38rem pane and three by three from 66rem.
 */
export const LETTER_CARD_COLUMNS = "@min-[38rem]:grid-cols-2 @min-[66rem]:grid-cols-3";

/**
 * The reading page when the text holds the answers (letters answered in their card heads): the text takes the width,
 * the question pane is a slim column of about 280px (at the exam scale) with the question and the answers so far.
 */
export const READING_COLUMNS_SLIM = "grid-cols-[minmax(0,1fr)_calc(280px*var(--exam-scale,1))]";
