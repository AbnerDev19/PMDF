import { useEffect, useState } from 'react';
import { onAuthStateChanged, type User } from 'firebase/auth';
import { BookOpen, CheckCheck, CloudCheck, LoaderCircle, LogIn, LogOut, ShieldCheck, Target } from 'lucide-react';
import { auth, firebaseConfigured, humanizeFirebaseError, signInWithGoogle, signOutUser, usingEmulators } from './lib/firebase';
import { hasStudyAccess, initializeStudyPlan } from './lib/study-store';
import StudyDashboard from './StudyDashboard';

type Phase = 'loading' | 'signed-out' | 'ready' | 'not-authorized' | 'error';

export default function App() {
  const [phase, setPhase] = useState<Phase>('loading');
  const [user, setUser] = useState<User | null>(null);
  const [error, setError] = useState('');
  const [signingIn, setSigningIn] = useState(false);
  const [retry, setRetry] = useState(0);

  useEffect(() => {
    if (!auth) { setPhase('signed-out'); return; }
    let current = 0;
    const unsubscribe = onAuthStateChanged(auth, async nextUser => {
      const version = ++current;
      setUser(nextUser); setError('');
      if (!nextUser) { setPhase('signed-out'); return; }
      setPhase('loading');
      try {
        const allowed = await hasStudyAccess(nextUser.uid);
        if (version !== current) return;
        if (!allowed) { setPhase('not-authorized'); return; }
        await initializeStudyPlan(nextUser.uid);
        if (version === current) setPhase('ready');
      } catch (err) {
        if (version === current) { setError(humanizeFirebaseError(err)); setPhase('error'); }
      }
    }, err => { setError(humanizeFirebaseError(err)); setPhase('error'); });
    return () => { ++current; unsubscribe(); };
  }, [retry]);

  async function signIn() {
    if (signingIn) return;
    setSigningIn(true); setError('');
    try { await signInWithGoogle(); }
    catch (err) { setError(humanizeFirebaseError(err)); }
    finally { setSigningIn(false); }
  }

  if (phase === 'ready' && user) return <StudyDashboard key={user.uid} user={user} />;

  return (
    <main className="auth-page">
      <section className="auth-story">
        <div className="brand"><span className="brand-icon"><Target size={29} /></span><span>meu foco<span className="brand-dot">.</span></span></div>
        <div className="auth-story-content">
          <span className="auth-eyebrow">SOLDADO PMDF</span>
          <h1>Um passo de cada vez.<br /><span>Mais perto do seu objetivo.</span></h1>
          <p>Seu espaço para organizar os estudos, marcar o que aprendeu e voltar ao que merece atenção.</p>
          <div className="auth-features"><span><BookOpen size={19} />Matérias do seu jeito</span><span><CheckCheck size={19} />Cada avanço registrado</span><span><CloudCheck size={19} />Seu progresso com você</span></div>
        </div>
        <p className="auth-story-footer">Foco no processo. Constância na preparação.</p>
      </section>
      <section className="auth-panel">
        <div className="auth-card">
          <span className="auth-symbol"><ShieldCheck size={28} /></span>
          {phase === 'loading' && firebaseConfigured ? <><h2>Preparando seu espaço</h2><p>Conferindo sua conta e carregando seu plano de estudos.</p><LoaderCircle className="spinning" size={25} /></> : !firebaseConfigured ? <><h2>Seu espaço está quase pronto</h2><p>O site está aguardando a configuração do Firebase para ativar o login e o salvamento dos estudos.</p><div className="setup-note">A configuração está explicada no guia que acompanha o código.</div><a className="button primary" href="https://github.com/AbnerDev19/PMDF/blob/main/estudos/README.md" target="_blank" rel="noreferrer">Abrir guia de configuração</a></> : phase === 'not-authorized' ? <><h2>Esta conta ainda não tem acesso</h2><p>Entre com a conta autorizada para abrir seu plano pessoal. A liberação do primeiro acesso é feita na configuração do Firebase.</p><button className="button primary" onClick={() => void signOutUser().catch(err => setError(humanizeFirebaseError(err)))}><LogOut size={18} />Trocar de conta</button><button className="text-button" onClick={() => setRetry(value => value + 1)}>Já fui autorizado. Tentar novamente</button></> : phase === 'error' ? <><h2>Vamos tentar de novo?</h2><p>Não foi possível abrir seus estudos agora.</p><button className="button primary" onClick={() => setRetry(value => value + 1)}>Tentar novamente</button><button className="text-button" onClick={() => void signOutUser().catch(err => setError(humanizeFirebaseError(err)))}>Trocar de conta</button></> : <><span className="eyebrow">SEU PLANO PESSOAL</span><h2>Bom ter você por aqui.</h2><p>Entre para continuar sua preparação e acompanhar cada conquista.</p><button className="button google-login" disabled={signingIn} onClick={() => void signIn()}>{signingIn ? <LoaderCircle className="spinning" size={19} /> : <LogIn size={19} />}{signingIn ? 'Abrindo o login...' : 'Entrar com Google'}</button><p className="auth-privacy"><ShieldCheck size={14} />Acesso reservado à sua conta autorizada.</p></>}
          {error && <div className="auth-error" role="alert">{error}</div>}
          {usingEmulators && <p className="emulator-note">Ambiente local de desenvolvimento. Dados de teste.</p>}
        </div>
        <p className="auth-footnote">Meu foco · Preparação para Soldado PMDF</p>
      </section>
    </main>
  );
}
