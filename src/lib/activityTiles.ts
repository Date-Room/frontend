/** Square artwork per activity, used by the lobby cards and the activity
 *  invite. One map rather than one per surface — they drifted otherwise. */
export const ACTIVITY_TILES: Record<string, string> = {
  vision_board: "/dock-tiles/vision-board.webp",
  fridge_notes: "/dock-tiles/fridge-notes.webp",
  bookshelf: "/dock-tiles/bookshelf.webp",
  room_details: "/dock-tiles/room-details.webp",
  questions: "/dock-tiles/questions.webp",
  this_or_that: "/dock-tiles/this-or-that.webp",
  the_36: "/dock-tiles/the-36.webp",
  "2_truths": "/dock-tiles/2-truths.webp",
  truth_or_dare: "/dock-tiles/truth-or-dare.webp",
  one_has_to_go: "/dock-tiles/one-has-to-go.webp",
  pick_a_door: "/dock-tiles/pick-a-door.webp",
  rank_it: "/dock-tiles/rank-it.webp",
  guacamole: "/dock-tiles/guacamole.webp",
  watch: "/dock-tiles/watch.webp",
  dj: "/dock-tiles/dj.webp",
  chat: "/dock-tiles/chat.webp",
  // Squad games. Clue Me In keeps its old id, heads_up.
  most_likely: "/dock-tiles/most-likely.webp",
  who_said_it: "/dock-tiles/who-said-it.webp",
  imposter: "/dock-tiles/imposter.webp",
  spill_tea: "/dock-tiles/spill-the-tea.webp",
  heads_up: "/dock-tiles/clue-me-in.webp",
};

/** What stands for a squad's room: friends round a table, as `table.webp` is a
 *  table for two. Photo by the OurWhisky Foundation on Unsplash (Unsplash
 *  License): https://unsplash.com/photos/jlXtAvGx_hg */
export const SQUAD_PHOTO = "/landing/friends.webp";
