export type Answer = "yes" | "maybe" | "no";

export interface Plan {
  id: string;
  slug: string;
  title: string;
  place: string | null;
  place_url: string | null;
  /** Candidate start times when friends vote on the day. null for a plan with one fixed time. */
  slots: string[] | null;
  /** The winning time, frozen at the deadline. */
  locked_slot: string | null;
  starts_at: string;
  deadline: string;
  min_people: number;
  organiser_name: string;
  manage_token: string;
  from_slug: string | null;
  created_at: string;
  /** Private. Never sent to the browser. */
  organiser_email: string | null;
  organiser_tz: string | null;
  notified_enough: boolean;
  notified_lock: boolean;
  notified_checkin: boolean;
}

export interface Reply {
  id: string;
  plan_id: string;
  name: string;
  name_key: string;
  answer: Answer;
  client_id: string;
  updated_at: string;
  /** The times this person can do, for plans where friends vote on the day. */
  slots: string[] | null;
}

/** What the browser is allowed to see. No tokens, no client ids. */
export interface PublicPlan {
  slug: string;
  title: string;
  place: string | null;
  place_url: string | null;
  /** Candidate start times when friends vote on the day. null for a plan with one fixed time. */
  slots: string[] | null;
  /** The winning time, frozen at the deadline. */
  locked_slot: string | null;
  starts_at: string;
  deadline: string;
  min_people: number;
  organiser_name: string;
  from_slug: string | null;
}

export interface PublicReply {
  name: string;
  answer: Answer;
  updated_at: string;
  mine: boolean;
  slots: string[] | null;
}

export interface PlanPayload {
  plan: PublicPlan;
  replies: PublicReply[];
  isOrganiser: boolean;
  organiserHasEmail: boolean;
  serverNow: string;
}
