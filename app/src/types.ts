export type Question = {
  id: string;
  bookId: string;
  chapterId: string;
  stems: string[];
  correct: string[];
  distractors: string[];
  explanation: string;
  sourceExcerpt: string;
  difficulty: 1 | 2 | 3;
  status: "ok" | "flagged";
  /** Free-form tags, e.g. "wejściówka 1: historia i współczesność". Exams in index.json group by tag. */
  tags?: string[];
  /**
   * Picture question: a real diagram from the notes or slides with the asked-about labels masked
   * (paths relative to data/). `reveal` is the unmasked original, shown after answering.
   * Shown only when the user turns picture questions on.
   */
  image?: { src: string; alt: string; reveal?: string };
};

export type ChapterFile = {
  bookId: string;
  chapterId: string;
  chapterTitle: string;
  sourceHash: string;
  questions: Question[];
};

/** `cheatsheet`: a markdown note exists at data/cheatsheets/<bookId>/<chapterId>.md */
/** `imageCount`: how many of `questionCount` are picture questions (left out unless the user turns them on). */
export type IndexChapter = { id: string; title: string; questionCount: number; imageCount?: number; cheatsheet?: boolean };
export type IndexBook = { id: string; title: string; chapters: IndexChapter[] };
export type IndexExamSource = { bookId: string; chapterId: string; questionCount: number; imageCount?: number };
/** `cheatsheet`: a markdown note exists at data/cheatsheets/_zaliczenia/<id>.md */
/** `domain`: the „Dziedzina” the exam belongs to (from its sources' books). */
export type IndexExam = { id: string; title: string; tag: string; questionCount: number; imageCount?: number; sources: IndexExamSource[]; cheatsheet?: boolean; domain?: string };
export type IndexSubject = { id: string; title: string; books: string[] };
export type IndexSemester = { id: string; title: string; subjects: string[] };
/** „Dziedzina” – the widest category (Psychologia, Angielski…): a set of subjects with its own colour theme. */
export type IndexDomain = { id: string; title: string; icon?: string; subjects: string[] };
export type Index = { books: IndexBook[]; exams?: IndexExam[]; subjects?: IndexSubject[]; semesters?: IndexSemester[]; domains?: IndexDomain[] };

export type Rng = () => number;

export type Option = { text: string; correct: boolean };
export type Rendered = { question: Question; stem: string; options: Option[]; correctIndex: number };
export type Answered = Rendered & { chosen: number; correctAnswer: boolean };
