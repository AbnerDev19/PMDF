import { useEffect, useRef, useState } from "react";
import { BookOpen, Check, CheckCheck, ChevronDown, CloudCheck, CloudUpload, LayoutGrid, ListChecks, LoaderCircle, Menu, LogOut, Pencil, Plus, RotateCcw, Search, ShieldCheck, Sparkles, Target, Trash2, X } from "lucide-react";
import type { StudyData, Subject, Topic } from "@/lib/study-types";
import type { User } from "firebase/auth";
import { readStudyData, mutateStudyData } from "@/lib/study-store";
import { humanizeFirebaseError, signOutUser } from "@/lib/firebase";

const SOURCE = "https://www.sinj.df.gov.br/sinj/TextoArquivoDiario.aspx?id_file=876a4f4d-ffe3-3705-a8ca-ef0255d614dd";
const COLORS = ["green", "blue", "amber", "purple", "rose", "teal"];
type View = "studies" | "review" | "progress";
type Filter = "all" | "pending" | "done" | "review";
type DialogState = { kind: "topic"; topic?: Topic } | { kind: "subject"; subject?: Subject } | null;
const normalize = (text: string) => text.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
const shortDate = (date: string) => new Intl.DateTimeFormat("pt-BR", { day: "2-digit", month: "short", timeZone: "America/Sao_Paulo" }).format(new Date(date));

export default function StudyDashboard({ user }: { user: User }) {
  const firstName = user.displayName?.trim().split(/\s+/)[0] || "Meu espaço";
  const initial = firstName.charAt(0).toUpperCase();
  const [data, setData] = useState<StudyData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [selected, setSelected] = useState("");
  const [view, setView] = useState<View>("studies");
  const [filter, setFilter] = useState<Filter>("all");
  const [search, setSearch] = useState("");
  const [menuOpen, setMenuOpen] = useState(false);
  const [dialog, setDialog] = useState<DialogState>(null);
  const [deleteConfirm, setDeleteConfirm] = useState(false);
  const [notice, setNotice] = useState("");
  const dialogRef = useRef<HTMLDialogElement>(null);
  const mutationInProgress = useRef(false);

  async function loadData() {
    setLoading(true); setError("");
    try {
      const next = await readStudyData(user.uid);
      setData(next);
      setSelected(current => next.subjects.some(s => s.id === current) ? current : next.subjects[0]?.id ?? "");
    } catch (err) { setError(humanizeFirebaseError(err)); }
    finally { setLoading(false); }
  }

  useEffect(() => { void loadData(); }, [user.uid]);
  useEffect(() => { if (!notice) return; const timer = setTimeout(() => setNotice(""), 4200); return () => clearTimeout(timer); }, [notice]);
  useEffect(() => {
    if (dialog && dialogRef.current && !dialogRef.current.open) dialogRef.current.showModal();
    if (!dialog && dialogRef.current?.open) dialogRef.current.close();
    setDeleteConfirm(false);
  }, [dialog]);

  async function mutate(payload: Record<string, unknown>, successMessage?: string): Promise<boolean> {
    if (mutationInProgress.current) return false;
    if (!navigator.onLine) { setError("Você está sem conexão. Reconecte para salvar seu progresso."); return false; }
    mutationInProgress.current = true; setBusy(true); setError("");
    try {
      await mutateStudyData(user.uid, payload);
      try {
        const result = await readStudyData(user.uid);
        setData(result);
        setSelected(current => result.subjects.some((s: Subject) => s.id === current) ? current : result.subjects[0]?.id ?? "");
      } catch {
        setError("Sua alteração foi salva, mas a lista não atualizou. Toque em Tentar novamente.");
      }
      if (successMessage) setNotice(successMessage);
      return true;
    } catch (err) { setError(humanizeFirebaseError(err)); return false; }
    finally { mutationInProgress.current = false; setBusy(false); }
  }

  const subjects = data?.subjects ?? [];
  const topics = data?.topics ?? [];
  const doneCount = topics.filter(t => t.completed).length;
  const reviewCount = topics.filter(t => t.review).length;
  const percent = topics.length ? Math.round(doneCount / topics.length * 100) : 0;
  const normalizedSearch = normalize(search).trim();
  const matches = (text: string) => normalize(text).includes(normalizedSearch);
  const shownSubjects = subjects.filter(s => matches(s.name) || topics.some(t => t.subjectId === s.id && matches(t.title + " " + t.notes)));
  const subject = shownSubjects.find(s => s.id === selected) ?? shownSubjects[0];
  const subjectTopics = topics.filter(t => t.subjectId === subject?.id);
  const subjectDone = subjectTopics.filter(t => t.completed).length;
  const subjectPercent = subjectTopics.length ? Math.round(subjectDone / subjectTopics.length * 100) : 0;
  const visibleTopics = (view === "review" ? topics.filter(t => t.review) : subjectTopics)
    .filter(t => !normalizedSearch || matches(t.title + " " + t.notes) || matches(subjects.find(s => s.id === t.subjectId)?.name ?? ""))
    .filter(t => filter === "all" || filter === "pending" && !t.completed || filter === "done" && t.completed || filter === "review" && t.review);

  function changeView(next: View) { setView(next); setFilter("all"); setSearch(""); setMenuOpen(false); }
  function closeDialog() { if (!busy) setDialog(null); }
  async function saveDialog(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!dialog) return;
    const values = new FormData(event.currentTarget);
    if (dialog.kind === "subject") {
      const name = String(values.get("name") ?? "").trim();
      if (!name) return;
      const ok = await mutate({ action: dialog.subject ? "update-subject" : "add-subject", id: dialog.subject?.id, name }, dialog.subject ? "Matéria atualizada." : "Matéria adicionada ao seu plano.");
      if (ok) setDialog(null);
    } else {
      const title = String(values.get("title") ?? "").trim();
      const notes = String(values.get("notes") ?? "").trim();
      const subjectId = String(values.get("subjectId"));
      if (!title) return;
      const ok = await mutate({ action: dialog.topic ? "update-topic" : "add-topic", id: dialog.topic?.id, title, notes, subjectId }, dialog.topic ? "Assunto atualizado." : "Novo assunto adicionado.");
      if (ok) { setSelected(subjectId); setView("studies"); setFilter("all"); setSearch(""); setDialog(null); }
    }
  }

  return (
    <div className="app-shell">
      {menuOpen && <button className="sidebar-scrim" onClick={() => setMenuOpen(false)} aria-label="Fechar menu" />}
      <aside className={`sidebar ${menuOpen ? "is-open" : ""}`}>
        <a className="brand" href="/" aria-label="Meu foco, início"><span className="brand-icon"><Target size={25} strokeWidth={1.8} /></span><span>meu foco<span className="brand-dot">.</span></span></a>
        <button className="sidebar-close icon-button" onClick={() => setMenuOpen(false)} aria-label="Fechar menu"><X size={22} /></button>
        <div className="exam-block"><div className="exam-icon"><ShieldCheck size={22} /></div><div><strong>PMDF</strong><span>Preparação para Soldado</span></div></div>
        <div className="nav-caption">SEU ESPAÇO</div>
        <nav aria-label="Navegação principal">
          <button className={`nav-item ${view === "studies" ? "active" : ""}`} onClick={() => changeView("studies")}><ListChecks size={20} />Meus estudos</button>
          <button className={`nav-item ${view === "review" ? "active" : ""}`} onClick={() => changeView("review")}><RotateCcw size={19} />Para revisar{reviewCount > 0 && <span className="nav-count">{reviewCount}</span>}</button>
          <button className={`nav-item ${view === "progress" ? "active" : ""}`} onClick={() => changeView("progress")}><LayoutGrid size={19} />Meu progresso</button>
        </nav>
        <div className="sidebar-note"><span className="small-spark"><Sparkles size={18} /></span><h3>Constância faz diferença.</h3><p>Um pouco hoje.<br />Mais perto amanhã.</p><div className="note-line" /></div>
        <div className="sidebar-bottom"><div className="avatar">{initial}</div><div><strong>{firstName}</strong><span>Meu plano pessoal</span></div><button className="logout-button" disabled={busy} onClick={() => void signOutUser().catch(err => setError(humanizeFirebaseError(err)))} aria-label="Sair da conta" title="Sair da conta"><LogOut size={18} /></button></div>
      </aside>

      <div className="main-wrap">
        <header className="topbar"><div className="breadcrumbs"><button className="mobile-menu icon-button" onClick={() => setMenuOpen(true)} aria-label="Abrir menu"><Menu size={23} /></button><span>Minha preparação</span><span className="breadcrumb-separator">/</span><strong>Soldado PMDF</strong></div><div className={`sync-state ${error ? "has-error" : ""}`} aria-live="polite">{loading || busy ? <><CloudUpload size={17} /><span>{loading ? "Carregando" : "Salvando"}</span></> : error ? <><CloudUpload size={17} /><span>Confira a conexão</span></> : <><CloudCheck size={17} /><span>Alterações salvas</span></>}</div></header>
        <main>
          <section className="welcome"><div><div className="eyebrow"><span className="eyebrow-line" />FOCO NA SUA PREPARAÇÃO</div><h1>Seu objetivo. <span>Seu ritmo.</span></h1><p>Organize seus estudos e acompanhe cada conquista.</p></div><button className="button primary add-main" disabled={loading || !data || busy} onClick={() => setDialog(subjects.some(s => !s.deleting) ? { kind: "topic" } : { kind: "subject" })}><Plus size={18} />Adicionar assunto</button></section>

          {error && <div className="error-banner" role="alert"><div><strong>{error}</strong><span>Confira sua conexão e tente novamente.</span></div><button className="button secondary" onClick={() => void loadData()} disabled={loading || busy}>Tentar novamente</button></div>}

          <section className={`stats-grid ${loading ? "loading" : ""}`} aria-label="Resumo dos estudos" aria-busy={loading}>
            <div className="stat-card progress-stat"><div className="stat-top"><span>Progresso dos assuntos</span><div className="stat-icon"><Target size={19} /></div></div><div className="stat-value">{loading ? "—" : percent}<span>%</span><span className="stat-note">do seu plano</span></div><div className="progress-track" role="progressbar" aria-label="Progresso geral" aria-valuenow={percent} aria-valuemin={0} aria-valuemax={100}><div style={{ width: `${percent}%` }} /></div></div>
            <div className="stat-card"><div className="stat-top"><span>Assuntos estudados</span><div className="stat-icon"><CheckCheck size={20} /></div></div><div className="stat-value">{loading ? "—" : doneCount}<span className="stat-denominator">/ {loading ? "—" : topics.length}</span></div><p>{doneCount ? "Cada marcação conta. Continue assim!" : "Tudo começa com o primeiro assunto."}</p></div>
            <button className="stat-card review-stat" onClick={() => changeView("review")}><div className="stat-top"><span>Na sua lista de revisão</span><div className="stat-icon amber"><RotateCcw size={18} /></div></div><div className="stat-value">{loading ? "—" : reviewCount}<span className="stat-note">{reviewCount === 1 ? "assunto" : "assuntos"}</span></div><p>{reviewCount ? "Retome o que merece mais atenção." : "Marque o que você quer revisitar."}</p></button>
          </section>

          <section className="plan-section">
            <div className="section-heading"><div><h2>{view === "review" ? "Hora de revisar" : view === "progress" ? "Cada passo aparece aqui" : "Meu plano de estudos"}</h2><p>{view === "review" ? "Os assuntos que você separou para voltar depois." : view === "progress" ? "Acompanhe seu avanço em cada matéria." : "Escolha uma matéria e continue de onde parou."}</p></div><label className="search-field"><Search size={18} /><input aria-label="Buscar matéria ou assunto" placeholder="Buscar matéria ou assunto..." value={search} onChange={e => setSearch(e.target.value)} />{search && <button onClick={() => setSearch("")} aria-label="Limpar busca"><X size={15} /></button>}</label></div>

            {loading ? <div className="loading-panel"><LoaderCircle className="spinning" size={26} /><p>Preparando seu espaço de estudos...</p></div> : !data ? <div className="empty-state"><BookOpen size={30} /><h3>Seu plano está esperando por você</h3><p>Tente carregar novamente para acessar seus assuntos.</p></div> : view === "progress" ? (
              <div className="progress-grid">{shownSubjects.map(s => {
                const own = topics.filter(t => t.subjectId === s.id); const complete = own.filter(t => t.completed).length; const percentage = own.length ? Math.round(complete / own.length * 100) : 0;
                return <button key={s.id} className="subject-progress-card" onClick={() => { setSelected(s.id); changeView("studies"); }}><span className={`subject-color ${COLORS[s.colorIndex % COLORS.length]}`}><BookOpen size={20} /></span><h3>{s.name}</h3><div className="subject-progress-numbers"><span>{complete} de {own.length} estudados</span><strong>{percentage}%</strong></div><div className="progress-track"><div style={{ width: `${percentage}%` }} /></div></button>;
              })}{!shownSubjects.length && <div className="empty-state"><Search size={28} /><h3>Nenhuma matéria encontrada</h3><p>Tente outra palavra na busca.</p></div>}</div>
            ) : (
              <div className={`study-workspace ${view === "review" ? "review-workspace" : ""}`}>
                {view === "studies" && <aside className="subject-panel"><div className="subject-panel-header"><h3>Matérias <span>{subjects.length}</span></h3><button className="icon-button" disabled={busy} onClick={() => setDialog({ kind: "subject" })} aria-label="Adicionar matéria" title="Adicionar matéria"><Plus size={19} /></button></div><div className="subject-list" aria-label="Matérias">{shownSubjects.map(s => {
                  const own = topics.filter(t => t.subjectId === s.id); const complete = own.filter(t => t.completed).length;
                  return <button key={s.id} className={`subject-item ${subject?.id === s.id ? "selected" : ""}`} aria-pressed={subject?.id === s.id} onClick={() => { setSelected(s.id); setFilter("all"); }}><span className={`subject-color ${COLORS[s.colorIndex % COLORS.length]}`}><BookOpen size={17} /></span><span className="subject-name"><strong>{s.name}</strong><span>{s.deleting ? "Exclusão pendente" : `${complete} de ${own.length} assuntos`}</span></span>{own.length > 0 && own.length === complete ? <Check className="subject-done" size={16} /> : <span className="subject-mini-progress" style={{ background: `conic-gradient(var(--green) ${own.length ? complete / own.length * 360 : 0}deg, var(--border) 0deg)` }} />}</button>;
                })}{!shownSubjects.length && <p className="no-subjects">Nenhuma matéria encontrada.</p>}</div><button className="add-subject" disabled={busy} onClick={() => setDialog({ kind: "subject" })}><Plus size={16} />Nova matéria</button></aside>}

                <section className="topics-panel" aria-label={view === "review" ? "Assuntos para revisar" : subject?.name ?? "Assuntos"}>
                  {view === "studies" && subject?.deleting && <div className="resume-deletion" role="status"><p>A exclusão desta matéria não terminou. Retome para concluir.</p><button className="button secondary" disabled={busy} onClick={() => void mutate({ action: "delete-subject", id: subject.id }, "Matéria excluída.")}>Retomar exclusão</button></div>}
                  <div className="topics-heading"><div><span className="topic-group">{view === "review" ? "RELEMBRAR TAMBÉM É AVANÇAR" : subject?.groupName || "SEU PLANO PERSONALIZADO"}</span><div className="topic-title-row"><h3>{view === "review" ? "Sua lista de revisão" : subject?.name || "Sua próxima matéria"}</h3>{view === "studies" && subject && <button className="icon-button edit-subject" disabled={busy || subject.deleting} onClick={() => setDialog({ kind: "subject", subject })} aria-label={`Editar matéria ${subject.name}`}><Pencil size={16} /></button>}</div><p>{view === "review" ? `${reviewCount} ${reviewCount === 1 ? "assunto separado" : "assuntos separados"} para reforçar seus conhecimentos.` : `${subjectDone} de ${subjectTopics.length} assuntos estudados`}</p></div>{view === "studies" && <div className="subject-percentage">{subjectPercent}<span>%</span></div>}</div>
                  {view === "studies" && <div className="topic-progress-track" role="progressbar" aria-label="Progresso da matéria" aria-valuemin={0} aria-valuemax={100} aria-valuenow={subjectPercent}><div style={{ width: `${subjectPercent}%` }} /></div>}
                  <div className="topic-toolbar"><div className="filter-tabs" aria-label="Filtrar assuntos">{([['all','Todos'],['pending','Pendentes'],['done','Estudados'], ...(view === "studies" ? [['review','Revisar']] : [])] as [Filter, string][]).map(([key,label]) => <button key={key} aria-pressed={filter === key} className={filter === key ? "selected" : ""} onClick={() => setFilter(key)}>{label}</button>)}</div><span className="result-count">{visibleTopics.length} {visibleTopics.length === 1 ? "assunto" : "assuntos"}</span></div>

                  <div className="topic-list">{visibleTopics.map(t => <div className={`topic-row ${t.completed ? "is-completed" : ""}`} key={t.id}><label className="topic-checkbox"><input type="checkbox" checked={t.completed} disabled={busy || !!subjects.find(s => s.id === t.subjectId)?.deleting} onChange={() => void mutate({ action: "toggle-completed", id: t.id, value: !t.completed }, t.completed ? "Assunto marcado como pendente." : "Mais um assunto estudado. Bom trabalho!")} aria-label={`Marcar ${t.title} como ${t.completed ? "pendente" : "estudado"}`} /><span><Check size={14} strokeWidth={3} /></span></label><button className="topic-content" disabled={busy || !!subjects.find(s => s.id === t.subjectId)?.deleting} onClick={() => setDialog({ kind: "topic", topic: t })}><strong>{t.title}</strong><span>{view === "review" ? subjects.find(s => s.id === t.subjectId)?.name : t.notes ? t.notes : t.completed && t.completedAt ? `Estudado em ${shortDate(t.completedAt)}` : "Pronto para o próximo passo"}</span></button><span className={`topic-status ${t.completed ? "done" : ""}`}>{t.completed ? "Estudado" : "A estudar"}</span><button className={`review-button icon-button ${t.review ? "is-marked" : ""}`} disabled={busy || !!subjects.find(s => s.id === t.subjectId)?.deleting} aria-label={`${t.review ? "Retirar" : "Adicionar"} ${t.title} ${t.review ? "da" : "à"} revisão`} aria-pressed={t.review} title={t.review ? "Retirar da revisão" : "Revisar depois"} onClick={() => void mutate({ action: "toggle-review", id: t.id, value: !t.review }, t.review ? "Assunto retirado da revisão." : "Assunto separado para revisar.")}><RotateCcw size={17} /></button><button className="icon-button topic-edit" disabled={busy || !!subjects.find(s => s.id === t.subjectId)?.deleting} onClick={() => setDialog({ kind: "topic", topic: t })} aria-label={`Editar ${t.title}`}><Pencil size={16} /></button></div>)}
                    {!visibleTopics.length && <div className="empty-state"><span className="empty-icon">{view === "review" ? <RotateCcw size={25} /> : filter === "done" ? <CheckCheck size={25} /> : <BookOpen size={25} />}</span><h3>{normalizedSearch ? "Nenhum resultado por aqui" : view === "review" || filter === "review" ? "Sua revisão começa com uma marcação" : filter === "done" ? "Sua primeira conquista vem aí" : filter === "pending" && subjectTopics.length ? "Tudo estudado por aqui!" : "Espaço para um novo assunto"}</h3><p>{normalizedSearch ? "Tente buscar por outro nome ou assunto." : view === "review" || filter === "review" ? "Use o ícone de revisão ao lado de um assunto para voltar a ele depois." : filter === "done" ? "Marque um assunto como estudado e acompanhe seu avanço." : filter === "pending" && subjectTopics.length ? "Você pode revisar os assuntos ou adicionar novos." : "Adicione os conteúdos que fazem parte da sua preparação."}</p>{normalizedSearch && <button className="text-button" onClick={() => setSearch("")}>Limpar busca</button>}</div>}
                  </div>
                  {view === "studies" && <button className="add-topic-row" disabled={busy || !subject || subject.deleting} onClick={() => setDialog({ kind: "topic" })}><Plus size={18} />Adicionar assunto nesta matéria</button>}
                  <div className="panel-tip"><span><Check size={15} /></span>Marque o que estudou. Use <RotateCcw size={14} /> para revisar depois.</div>
                </section>
              </div>
            )}
          </section>
          <footer className="page-footer"><p><BookOpen size={14} /><span>Base inicial: edital de 2023. Lista resumida e editável.</span><a href={SOURCE} target="_blank" rel="noreferrer">Consultar edital</a></p><span>Um passo de cada vez.</span></footer>
        </main>
      </div>

      {notice && <div className="toast" role="status"><span><Check size={16} /></span>{notice}<button onClick={() => setNotice("")} aria-label="Fechar aviso"><X size={16} /></button></div>}
      <dialog className="edit-dialog" aria-labelledby="study-dialog-title" ref={dialogRef} onCancel={e => { e.preventDefault(); closeDialog(); }} onClick={e => { if (e.target === e.currentTarget) closeDialog(); }}>
        {dialog && <form key={dialog.kind + (dialog.kind === "topic" ? dialog.topic?.id || "new" : dialog.subject?.id || "new")} onSubmit={saveDialog}><div className="dialog-heading"><div><span className="eyebrow">SEU PLANO, DO SEU JEITO</span><h2 id="study-dialog-title">{dialog.kind === "subject" ? dialog.subject ? "Editar matéria" : "Nova matéria" : dialog.topic ? "Editar assunto" : "Novo assunto"}</h2></div><button className="icon-button" type="button" onClick={closeDialog} disabled={busy} aria-label="Fechar janela"><X size={21} /></button></div>
          {dialog.kind === "subject" ? <label className="form-field">Nome da matéria<input name="name" autoFocus required maxLength={100} placeholder="Ex.: Informática" defaultValue={dialog.subject?.name} disabled={busy} /></label> : <><label className="form-field">Matéria<div className="select-wrap"><select name="subjectId" defaultValue={dialog.topic?.subjectId || (subject?.deleting ? undefined : subject?.id) || subjects.find(s => !s.deleting)?.id} required disabled={busy}>{subjects.filter(s => !s.deleting).map(s => <option value={s.id} key={s.id}>{s.name}</option>)}</select><ChevronDown size={17} /></div></label><label className="form-field">Nome do assunto<input name="title" autoFocus required maxLength={180} placeholder="Ex.: Concordância verbal" defaultValue={dialog.topic?.title} disabled={busy} /></label><label className="form-field">Anotações <span className="optional">(opcional)</span><textarea name="notes" rows={4} maxLength={2000} placeholder="Páginas, lembretes ou pontos para reforçar..." defaultValue={dialog.topic?.notes} disabled={busy} /></label></>}
          {error && <p className="form-error" role="alert">{error}</p>}
          {deleteConfirm ? <div className="delete-confirm"><p>{dialog.kind === "subject" ? "Excluir esta matéria e todos os seus assuntos?" : "Excluir este assunto do seu plano?"}</p><div><button type="button" className="button secondary" disabled={busy} onClick={() => setDeleteConfirm(false)}>Manter</button><button type="button" className="button danger" disabled={busy} onClick={async () => { const ok = await mutate({ action: dialog.kind === "subject" ? "delete-subject" : "delete-topic", id: dialog.kind === "subject" ? dialog.subject?.id : dialog.topic?.id }, "Item excluído do seu plano."); if (ok) setDialog(null); }}>Excluir</button></div></div> : <div className="dialog-actions">{(dialog.kind === "topic" && dialog.topic || dialog.kind === "subject" && dialog.subject) && <button type="button" className="delete-button" disabled={busy} onClick={() => setDeleteConfirm(true)} aria-label="Excluir"><Trash2 size={17} /></button>}<button type="button" className="button secondary cancel-button" disabled={busy} onClick={closeDialog}>Cancelar</button><button type="submit" className="button primary" disabled={busy}>{busy ? <LoaderCircle className="spinning" size={17} /> : <Check size={17} />}{busy ? "Salvando..." : "Salvar"}</button></div>}
        </form>}
      </dialog>
    </div>
  );
}
