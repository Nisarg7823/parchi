export const SECTIONS = ["complaint", "history", "allergy", "vital", "exam", "diagnosis", "test", "advice", "followup"] as const;
export type Section = (typeof SECTIONS)[number];
export type Status = "present" | "denied" | "unsure";

export type Line = {
  id: string;
  section: Section;
  text: string;
  quote: string; // the exact words this came from
  status: Status;
  source: "heard" | "typed" | "paper" | "desk"; // desk: a reading or allergy the assistant wrote at the front desk
  edited?: boolean;
  key?: string; // identity from the draft, survives edits
};

export type MedField = "strength" | "form" | "qty" | "freq" | "timing" | "duration" | "note";
export type Med = {
  id: string;
  heard: string; // name as spoken
  brand: string;
  generic: string;
  strength: string;
  form: string;
  qty: string;
  freq: string;
  timing: string;
  duration: string;
  note: string;
  action: "start" | "continue" | "stop";
  quote: string;
  source: "heard" | "typed" | "last";
  edited: MedField[]; // fields the doctor set; never overwritten by a new draft
  drafted?: Partial<Record<MedField, string>>;
  conflict?: string;
  nameEdited?: boolean;
};

export type Patient = { name: string; age: string; sex: string; weight: string; phone: string; pregnant: boolean };
export type Missed = { id: string; fact: string; quote: string; section: Section | "med"; critical: boolean };

export type Visit = {
  id: string;
  at: string;
  patient: Patient;
  transcript: string;
  lines: Line[];
  meds: Med[];
  acked: string[]; // flags the doctor has confirmed
  dropped: string[]; // keys of rows the doctor deleted
  approvedAt?: string;
  draftMs?: number;
  readyAt?: string; // when the first draft appeared
  ai?: string; // the slip as the AI wrote it, kept beside what the doctor approved
  reasons?: Record<string, string>; // why a flag was overridden, by flag id; stays in the saved visit only
  papers?: import("./papers").Paper[]; // read from photos, waiting for the doctor
  consent?: import("./consent-text").ConsentRecord; // the patient's answer for this visit; the server keeps the official record
  editing?: boolean; // an approved slip being changed on this device; never sent as a draft, because the server keeps the approved one until it is approved again
};

export type Letterhead = { name: string; quals: string; reg: string; clinic: string; address: string; phone: string };
export type Habit = { strength: string; form: string; qty: string; freq: string; timing: string; duration: string; n: number };
export type MedSet = { name: string; meds: Med[] };

export const uid = () => Math.random().toString(36).slice(2, 10);
export const blankPatient = (): Patient => ({ name: "", age: "", sex: "", weight: "", phone: "", pregnant: false });
export const visitId = () => (typeof crypto !== "undefined" && "randomUUID" in crypto ? crypto.randomUUID() : uid() + uid()); // old short ids stay valid
export const blankVisit = (): Visit => ({ id: visitId(), at: new Date().toISOString(), patient: blankPatient(), transcript: "", lines: [], meds: [], acked: [], dropped: [] });
export const blankMed = (): Med => ({ id: uid(), heard: "", brand: "", generic: "", strength: "", form: "", qty: "", freq: "", timing: "", duration: "", note: "", action: "start", quote: "", source: "typed", edited: [] });
