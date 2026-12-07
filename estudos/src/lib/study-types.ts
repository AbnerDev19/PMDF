export interface Subject {
  id: string;
  name: string;
  groupName: string;
  colorIndex: number;
  position: number;
  deleting?: boolean;
}
export interface Topic {
  id: string;
  subjectId: string;
  title: string;
  notes: string;
  completed: boolean;
  review: boolean;
  completedAt: string | null;
  updatedAt: string;
  position: number;
}
export interface StudyData { subjects: Subject[]; topics: Topic[]; }
