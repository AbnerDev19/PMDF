import {
  collection,
  deleteDoc,
  doc,
  getDocFromServer,
  getDocsFromServer,
  limit,
  query,
  runTransaction,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  where,
  writeBatch,
  type DocumentData,
  type Firestore,
} from 'firebase/firestore';
import { auth, db } from './firebase';
import { initialSubjects } from './study-seed';
import type { StudyData, Subject, Topic } from './study-types';

class StudyValidationError extends Error {
  constructor(message: string) { super(message); this.name = 'StudyValidationError'; }
}

class StudyAccessError extends Error {
  constructor(message: string) { super(message); this.name = 'StudyAccessError'; }
}

function context(uid: string): Firestore {
  if (!db || !auth) throw new StudyAccessError('O Firebase ainda não foi configurado neste site.');
  if (!uid || uid.length > 128 || uid.includes('/') || uid === '.' || uid === '..' || auth.currentUser?.uid !== uid) {
    throw new StudyAccessError('Entre na sua conta para acessar seus estudos.');
  }
  return db;
}

function text(value: unknown, label: string, maximum: number, optional = false): string {
  if (optional && value === undefined) return '';
  if (typeof value !== 'string') throw new StudyValidationError(`Confira o campo ${label}.`);
  const result = value.trim();
  if ((!optional && !result) || result.length > maximum) {
    throw new StudyValidationError(`${label} deve ter ${optional ? 'até' : 'entre 1 e'} ${maximum} caracteres.`);
  }
  return result;
}

function identifier(value: unknown): string {
  if (typeof value !== 'string' || !/^[A-Za-z0-9_-]{1,180}$/.test(value)) {
    throw new StudyValidationError('Este item não é válido. Atualize a página.');
  }
  return value;
}

function boolean(value: unknown): boolean {
  if (typeof value !== 'boolean') throw new StudyValidationError('A marcação enviada não é válida.');
  return value;
}

function iso(value: unknown): string {
  if (!(value instanceof Timestamp)) throw new StudyValidationError('Uma data do plano está inválida. Confira os dados no Firebase.');
  return value.toDate().toISOString();
}

function nextPosition(rows: { docs: Array<{ data(): DocumentData }> }): number {
  const maximum = rows.docs.reduce((max, item) => {
    const position = item.data().position;
    return Number.isInteger(position) ? Math.max(max, position as number) : max;
  }, -1);
  if (maximum >= 100000) throw new StudyValidationError('O limite de organização deste plano foi atingido.');
  return maximum + 1;
}

async function requireActiveSubject(database: Firestore, uid: string, id: string): Promise<void> {
  const snapshot = await getDocFromServer(doc(database, 'users', uid, 'subjects', id));
  if (!snapshot.exists()) throw new StudyValidationError('A matéria selecionada não foi encontrada. Atualize a página.');
  if (snapshot.data().deleting) throw new StudyValidationError('Esta matéria está sendo excluída. Conclua a exclusão antes de continuar.');
}

export async function hasStudyAccess(uid: string): Promise<boolean> {
  const database = context(uid);
  const snapshot = await getDocFromServer(doc(database, 'access', uid));
  return snapshot.exists() && snapshot.data().enabled === true;
}

export async function initializeStudyPlan(uid: string): Promise<void> {
  const database = context(uid);
  const marker = doc(database, 'users', uid, 'settings', 'plan');

  // A transaction keeps subjects, topics and the one-time marker atomic. It
  // retries safely if two devices initialize the same user's plan together.
  // The starter has 12 subject + 48 topic + 1 marker writes. Rules cache the
  // shared allowlist and 12 distinct getAfter parent checks (under the limit).
  await runTransaction(database, async transaction => {
    if ((await transaction.get(marker)).exists()) return;

    initialSubjects.forEach((subject, position) => {
      const subjectId = identifier(subject.key);
      transaction.set(doc(database, 'users', uid, 'subjects', subjectId), {
        name: text(subject.name, 'Nome da matéria', 100),
        groupName: text(subject.group, 'Grupo da matéria', 80),
        colorIndex: position % 6,
        position,
        deleting: false,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      subject.topics.forEach((title, topicPosition) => {
        transaction.set(doc(database, 'users', uid, 'topics', `${subjectId}-${topicPosition}`), {
          subjectId,
          title: text(title, 'Nome do assunto', 180),
          notes: '',
          completed: false,
          review: false,
          completedAt: null,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
          position: topicPosition,
        });
      });
    });
    transaction.set(marker, { initializedAt: serverTimestamp(), seedVersion: 'pmdf-2023-base-v1' });
  });
}

export async function readStudyData(uid: string): Promise<StudyData> {
  const database = context(uid);
  // Server reads deliberately reject offline/cache-only results. The UI must
  // not call a cached snapshot a confirmed cloud save.
  const [subjectSnapshot, topicSnapshot] = await Promise.all([
    getDocsFromServer(collection(database, 'users', uid, 'subjects')),
    getDocsFromServer(collection(database, 'users', uid, 'topics')),
  ]);
  const subjects: Subject[] = subjectSnapshot.docs.map(snapshot => {
    const row = snapshot.data();
    return {
      id: snapshot.id,
      name: row.name as string,
      groupName: row.groupName as string,
      colorIndex: row.colorIndex as number,
      position: row.position as number,
      deleting: row.deleting === true,
    };
  }).sort((a, b) => a.position - b.position || a.id.localeCompare(b.id));
  const subjectIds = new Set(subjects.map(subject => subject.id));
  const topics: Topic[] = topicSnapshot.docs.map(snapshot => {
    const row = snapshot.data();
    return {
      id: snapshot.id,
      subjectId: row.subjectId as string,
      title: row.title as string,
      notes: row.notes as string,
      completed: row.completed === true,
      review: row.review === true,
      completedAt: row.completedAt === null ? null : iso(row.completedAt),
      updatedAt: iso(row.updatedAt),
      position: row.position as number,
    };
  }).filter(topic => subjectIds.has(topic.subjectId))
    .sort((a, b) => a.position - b.position || a.id.localeCompare(b.id));
  return { subjects, topics };
}

async function deleteSubject(database: Firestore, uid: string, id: string): Promise<void> {
  const parent = doc(database, 'users', uid, 'subjects', id);
  // Freeze new/edited children before enumerating. The corresponding rules
  // prevent moving a topic into OR out of this subject after this write.
  await runTransaction(database, async transaction => {
    const snapshot = await transaction.get(parent);
    if (snapshot.exists() && !snapshot.data().deleting) {
      transaction.update(parent, { deleting: true, updatedAt: serverTimestamp() });
    }
  });

  // Every completed batch is durable. On a failed connection, retrying finds
  // only the remaining topics; the parent stays visible with deleting=true.
  while (true) {
    const children = await getDocsFromServer(query(
      collection(database, 'users', uid, 'topics'),
      where('subjectId', '==', id),
      limit(200),
    ));
    if (children.empty) break;
    const batch = writeBatch(database);
    children.docs.forEach(child => batch.delete(child.ref));
    await batch.commit();
  }

  // Reading first makes repeated/concurrent deletion attempts idempotent.
  await runTransaction(database, async transaction => {
    if ((await transaction.get(parent)).exists()) transaction.delete(parent);
  });
}

export async function mutateStudyData(uid: string, payload: Record<string, unknown>): Promise<void> {
  const database = context(uid);
  switch (payload.action) {
    case 'add-subject': {
      const name = text(payload.name, 'Nome da matéria', 100);
      const subjects = await getDocsFromServer(collection(database, 'users', uid, 'subjects'));
      if (subjects.size >= 100) throw new StudyValidationError('Seu plano pode ter até 100 matérias.');
      await setDoc(doc(collection(database, 'users', uid, 'subjects')), {
        name,
        groupName: 'MEU PLANO PERSONALIZADO',
        colorIndex: subjects.size % 6,
        position: nextPosition(subjects),
        deleting: false,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      return;
    }
    case 'update-subject': {
      const id = identifier(payload.id);
      const name = text(payload.name, 'Nome da matéria', 100);
      await requireActiveSubject(database, uid, id);
      await updateDoc(doc(database, 'users', uid, 'subjects', id), { name, updatedAt: serverTimestamp() });
      return;
    }
    case 'delete-subject':
      await deleteSubject(database, uid, identifier(payload.id));
      return;
    case 'add-topic': {
      const subjectId = identifier(payload.subjectId);
      const title = text(payload.title, 'Nome do assunto', 180);
      const notes = text(payload.notes, 'Anotações', 2000, true);
      await requireActiveSubject(database, uid, subjectId);
      const topics = await getDocsFromServer(query(collection(database, 'users', uid, 'topics'), where('subjectId', '==', subjectId)));
      if (topics.size >= 1000) throw new StudyValidationError('Esta matéria pode ter até 1.000 assuntos.');
      await setDoc(doc(collection(database, 'users', uid, 'topics')), {
        subjectId, title, notes,
        completed: false,
        review: false,
        completedAt: null,
        position: nextPosition(topics),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      return;
    }
    case 'update-topic': {
      const id = identifier(payload.id);
      const subjectId = identifier(payload.subjectId);
      const title = text(payload.title, 'Nome do assunto', 180);
      const notes = text(payload.notes, 'Anotações', 2000, true);
      await requireActiveSubject(database, uid, subjectId);
      await updateDoc(doc(database, 'users', uid, 'topics', id), { subjectId, title, notes, updatedAt: serverTimestamp() });
      return;
    }
    case 'delete-topic':
      await deleteDoc(doc(database, 'users', uid, 'topics', identifier(payload.id)));
      return;
    case 'toggle-completed': {
      const ref = doc(database, 'users', uid, 'topics', identifier(payload.id));
      const value = boolean(payload.value);
      await runTransaction(database, async transaction => {
        const snapshot = await transaction.get(ref);
        if (!snapshot.exists()) throw new StudyValidationError('O assunto não foi encontrado. Atualize a página.');
        const previous = snapshot.data();
        transaction.update(ref, {
          completed: value,
          completedAt: value ? previous.completed && previous.completedAt instanceof Timestamp ? previous.completedAt : serverTimestamp() : null,
          updatedAt: serverTimestamp(),
        });
      });
      return;
    }
    case 'toggle-review':
      await updateDoc(doc(database, 'users', uid, 'topics', identifier(payload.id)), {
        review: boolean(payload.value), updatedAt: serverTimestamp(),
      });
      return;
    default:
      throw new StudyValidationError('Esta operação não é válida. Atualize a página.');
  }
}
