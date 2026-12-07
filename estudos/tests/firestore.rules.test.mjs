import { after, before, beforeEach, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import {
  assertFails,
  assertSucceeds,
  initializeTestEnvironment,
} from '@firebase/rules-unit-testing';
import {
  collection,
  deleteDoc,
  doc,
  getDocFromServer,
  getDocsFromServer,
  runTransaction,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
} from 'firebase/firestore';

const PROJECT_ID = 'demo-meu-foco-pmdf';
const OWNER = 'abner-rules-test';
const OTHER = 'other-authorized-test';
let environment;

function ownerDatabase() { return environment.authenticatedContext(OWNER).firestore(); }
function subjectRef(database, id = 'portugues', uid = OWNER) { return doc(database, 'users', uid, 'subjects', id); }
function topicRef(database, id = 'interpretacao', uid = OWNER) { return doc(database, 'users', uid, 'topics', id); }
function markerRef(database, uid = OWNER) { return doc(database, 'users', uid, 'settings', 'plan'); }

function subjectData(overrides = {}) {
  return {
    name: 'Língua Portuguesa', groupName: 'CONHECIMENTOS BÁSICOS', colorIndex: 0,
    position: 0, deleting: false, createdAt: serverTimestamp(), updatedAt: serverTimestamp(),
    ...overrides,
  };
}

function topicData(overrides = {}) {
  return {
    subjectId: 'portugues', title: 'Interpretação de textos', notes: '',
    completed: false, review: false, completedAt: null,
    position: 0, createdAt: serverTimestamp(), updatedAt: serverTimestamp(),
    ...overrides,
  };
}

describe('Firestore: dados pessoais do Meu Foco', { concurrency: false }, () => {
  before(async () => {
    const endpoint = process.env.FIRESTORE_EMULATOR_HOST || '127.0.0.1:8080';
    const separator = endpoint.lastIndexOf(':');
    environment = await initializeTestEnvironment({
      projectId: PROJECT_ID,
      firestore: {
        host: endpoint.slice(0, separator),
        port: Number(endpoint.slice(separator + 1)),
        rules: await readFile(new URL('../firestore.rules', import.meta.url), 'utf8'),
      },
    });
  });

  beforeEach(async () => {
    await environment.clearFirestore();
    await environment.withSecurityRulesDisabled(async context => {
      const database = context.firestore();
      await Promise.all([
        setDoc(doc(database, 'access', OWNER), { enabled: true }),
        setDoc(doc(database, 'access', OTHER), { enabled: true }),
      ]);
    });
  });

  after(async () => { await environment?.cleanup(); });

  it('permite leitura e marcações somente ao dono autorizado', async () => {
    const database = ownerDatabase();
    await assertSucceeds(setDoc(subjectRef(database), subjectData()));
    await assertSucceeds(setDoc(topicRef(database), topicData()));
    await assertSucceeds(updateDoc(topicRef(database), {
      completed: true, completedAt: serverTimestamp(), review: true, updatedAt: serverTimestamp(),
    }));
    const saved = await assertSucceeds(getDocFromServer(topicRef(database)));
    assert.equal(saved.data().completed, true);
    assert.equal(saved.data().review, true);
    assert.ok(saved.data().completedAt instanceof Timestamp);
    await assertSucceeds(updateDoc(topicRef(database), {
      completed: false, completedAt: null, updatedAt: serverTimestamp(),
    }));
    assert.equal((await getDocFromServer(topicRef(database))).data().completedAt, null);
  });

  it('nega acesso anônimo e acesso de outro UID, mesmo que esse outro UID seja autorizado', async () => {
    const database = ownerDatabase();
    await setDoc(subjectRef(database), subjectData());
    const anonymous = environment.unauthenticatedContext().firestore();
    const another = environment.authenticatedContext(OTHER).firestore();
    await assertFails(getDocFromServer(subjectRef(anonymous)));
    await assertFails(setDoc(subjectRef(anonymous, 'novo'), subjectData()));
    await assertFails(getDocFromServer(subjectRef(another)));
    await assertFails(setDoc(subjectRef(another, 'novo'), subjectData()));
    await assertFails(getDocsFromServer(collection(another, 'users', OWNER, 'subjects')));
  });

  it('nega escrita sem allowlist e retira acesso quando enabled deixa de ser true', async () => {
    const unauthorizedUid = 'not-approved';
    const unauthorized = environment.authenticatedContext(unauthorizedUid).firestore();
    await assertSucceeds(getDocFromServer(doc(unauthorized, 'access', unauthorizedUid)));
    await assertFails(setDoc(subjectRef(unauthorized, 'novo', unauthorizedUid), subjectData()));
    const database = ownerDatabase();
    await setDoc(subjectRef(database), subjectData());
    await environment.withSecurityRulesDisabled(context => updateDoc(doc(context.firestore(), 'access', OWNER), { enabled: false }));
    await assertFails(getDocFromServer(subjectRef(database)));
    await assertFails(updateDoc(subjectRef(database), { name: 'Alteração', updatedAt: serverTimestamp() }));
  });

  it('impede que o cliente se autorize, liste autorizações ou altere a própria permissão', async () => {
    const database = ownerDatabase();
    assert.equal((await assertSucceeds(getDocFromServer(doc(database, 'access', OWNER)))).data().enabled, true);
    await assertFails(getDocFromServer(doc(database, 'access', OTHER)));
    await assertFails(getDocsFromServer(collection(database, 'access')));
    await assertFails(updateDoc(doc(database, 'access', OWNER), { enabled: false }));
    await assertFails(deleteDoc(doc(database, 'access', OWNER)));
    const unapproved = environment.authenticatedContext('self-approval').firestore();
    await assertFails(setDoc(doc(unapproved, 'access', 'self-approval'), { enabled: true }));
  });

  it('rejeita campos desconhecidos, tipos e tamanhos inválidos e createdAt reescrito', async () => {
    const database = ownerDatabase();
    await assertFails(setDoc(subjectRef(database), subjectData({ admin: true })));
    await assertFails(setDoc(subjectRef(database), subjectData({ name: '' })));
    await assertFails(setDoc(subjectRef(database), subjectData({ name: 'x'.repeat(101) })));
    await assertFails(setDoc(subjectRef(database), subjectData({ colorIndex: '0' })));
    await assertFails(setDoc(subjectRef(database), subjectData({ position: -1 })));
    await assertFails(setDoc(subjectRef(database), subjectData({ createdAt: Timestamp.fromMillis(1) })));
    await assertSucceeds(setDoc(subjectRef(database), subjectData()));
    await assertFails(updateDoc(subjectRef(database), { createdAt: Timestamp.fromMillis(1), updatedAt: serverTimestamp() }));
    await assertSucceeds(setDoc(topicRef(database), topicData()));
    await assertFails(updateDoc(topicRef(database), { createdAt: Timestamp.fromMillis(1), updatedAt: serverTimestamp() }));
    await assertFails(updateDoc(topicRef(database), { notes: 'x'.repeat(2001), updatedAt: serverTimestamp() }));
    await assertFails(updateDoc(topicRef(database), { completed: 'true', updatedAt: serverTimestamp() }));
    await assertFails(updateDoc(topicRef(database), { completed: true, completedAt: null, updatedAt: serverTimestamp() }));
    await assertFails(updateDoc(topicRef(database), { extraField: true, updatedAt: serverTimestamp() }));
  });

  it('valida o assunto pai e mantém a primeira data de conclusão enquanto o assunto está estudado', async () => {
    const database = ownerDatabase();
    await assertFails(setDoc(topicRef(database), topicData()));
    await setDoc(subjectRef(database), subjectData());
    await setDoc(topicRef(database), topicData());
    await updateDoc(topicRef(database), { completed: true, completedAt: serverTimestamp(), updatedAt: serverTimestamp() });
    const first = (await getDocFromServer(topicRef(database))).data().completedAt;
    await assertSucceeds(updateDoc(topicRef(database), { notes: 'Revisar depois', updatedAt: serverTimestamp() }));
    assert.ok((await getDocFromServer(topicRef(database))).data().completedAt.isEqual(first));
    await assertFails(updateDoc(topicRef(database), { completedAt: Timestamp.fromMillis(1), updatedAt: serverTimestamp() }));
    await assertFails(updateDoc(topicRef(database), { subjectId: 'parent-missing', updatedAt: serverTimestamp() }));
  });

  it('congela assuntos durante exclusão retomável e só permite apagar matéria marcada para exclusão', async () => {
    const database = ownerDatabase();
    await setDoc(subjectRef(database), subjectData());
    await setDoc(subjectRef(database, 'ingles'), subjectData({ name: 'Inglês' }));
    await setDoc(topicRef(database), topicData());
    await assertFails(deleteDoc(subjectRef(database)));
    await assertSucceeds(updateDoc(subjectRef(database), { deleting: true, updatedAt: serverTimestamp() }));
    await assertFails(setDoc(topicRef(database, 'new-topic'), topicData()));
    await assertFails(updateDoc(topicRef(database), { notes: 'Alteração tardia', updatedAt: serverTimestamp() }));
    await assertFails(updateDoc(topicRef(database), { subjectId: 'ingles', updatedAt: serverTimestamp() }));
    await assertFails(updateDoc(subjectRef(database), { deleting: false, updatedAt: serverTimestamp() }));
    assert.equal((await assertSucceeds(getDocFromServer(subjectRef(database)))).data().deleting, true);
    await assertSucceeds(deleteDoc(topicRef(database)));
    await assertSucceeds(deleteDoc(subjectRef(database)));
  });

  it('aceita a transação inicial com 12 matérias, 48 assuntos e marcador; inicialização é única', async () => {
    const database = ownerDatabase();
    async function initialize() {
      return runTransaction(database, async transaction => {
        if ((await transaction.get(markerRef(database))).exists()) return false;
        for (let subject = 0; subject < 12; subject++) {
          const parent = `subject-${subject}`;
          transaction.set(subjectRef(database, parent), subjectData({ name: `Matéria ${subject}`, position: subject, colorIndex: subject % 6 }));
          for (let topic = 0; topic < 4; topic++) {
            transaction.set(topicRef(database, `${parent}-${topic}`), topicData({ subjectId: parent, title: `Assunto ${topic}`, position: topic }));
          }
        }
        transaction.set(markerRef(database), { initializedAt: serverTimestamp(), seedVersion: 'pmdf-2023-base-v1' });
        return true;
      });
    }
    assert.equal(await assertSucceeds(initialize()), true);
    assert.equal((await getDocsFromServer(collection(database, 'users', OWNER, 'subjects'))).size, 12);
    assert.equal((await getDocsFromServer(collection(database, 'users', OWNER, 'topics'))).size, 48);
    assert.equal(await assertSucceeds(initialize()), false);
    await assertFails(updateDoc(markerRef(database), { seedVersion: 'overwrite' }));
    await assertFails(deleteDoc(markerRef(database)));
  });
});
