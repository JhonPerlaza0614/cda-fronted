import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { ChevronDown, Edit3, ExternalLink, FileText, Link2, Plus, RefreshCw, Save, Trash2, Upload, X } from 'lucide-react'
import { createPeriodo, updatePeriodo } from '../../services/academicService'
import {
  getPeriodos,
  desactivarPeriodo,
  extraerPeriodoDesdePdf,
  extraerPeriodoDesdeUrl,
  ESTADO_LABELS,
  ESTADOS_PERIODO,
} from '../../services/periodosService'
import { formatearFecha, formatearFechaHora } from '../../utils/formatoFechas'
import EliminarPeriodoModal from './EliminarPeriodoModal'

const URL_CONSULTA_RESOLUCIONES = 'https://registro.univalle.edu.co/'

const emptyForm = {
  nombre: '',
  numeroResolucion: '',
  fechaResolucion: '',
  fechaInicioSemestre: '',
  fechaFinSemestre: '',
  fechaAdicionInicio: '',
  fechaAdicionFin: '',
  fechaCancelacionInicio: '',
  fechaCancelacionFin: '',
  plazoDocenteInicio: '',
  plazoDocenteFin: '',
  plazoCoordinadorInicio: '',
  plazoCoordinadorFin: '',
  enlaceResolucion: '',
  version: null,
}

function toLocalDateTime(value) {
  if (!value) return ''
  const date = new Date(value)
  const pad = (part) => String(part).padStart(2, '0')
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`
}

function fromApi(periodo) {
  return Object.fromEntries(Object.entries(periodo).map(([key, value]) => (
    ['plazoDocenteInicio', 'plazoDocenteFin', 'plazoCoordinadorInicio', 'plazoCoordinadorFin'].includes(key)
      ? [key, toLocalDateTime(value)]
      : [key, value ?? '']
  )))
}

function toPayload(form) {
  const payload = { ...form }
  for (const key of ['plazoDocenteInicio', 'plazoDocenteFin', 'plazoCoordinadorInicio', 'plazoCoordinadorFin']) {
    payload[key] = payload[key] ? new Date(payload[key]).toISOString() : null
  }
  return payload
}

const dateFields = [
  ['fechaResolucion', 'Fecha de resolución'],
  ['fechaInicioSemestre', 'Inicio del semestre'],
  ['fechaFinSemestre', 'Fin del semestre'],
  ['fechaAdicionInicio', 'Inicio de adiciones y cancelaciones'],
  ['fechaAdicionFin', 'Fin de adiciones y cancelaciones'],
  ['fechaCancelacionInicio', 'Inicio de cancelaciones'],
  ['fechaCancelacionFin', 'Fin de cancelaciones'],
]

const MESES_PERIODO = [
  'Ene', 'Feb', 'Mar', 'Abr', 'May', 'Jun',
  'Jul', 'Ago', 'Sep', 'Oct', 'Nov', 'Dic',
]

const ANIOS_PERIODO = Array.from({ length: 11 }, (_, idx) => String(new Date().getFullYear() - 2 + idx))

function parseNombrePeriodo(nombre) {
  const m = String(nombre || '').trim().match(/^([A-Za-zÁÉÍÓÚáéíóú]{3,})[\s-]+([A-Za-zÁÉÍÓÚáéíóú]{3,})[\s-]+(\d{4})$/)
  if (m) {
    const norm = (s) => s.charAt(0).toUpperCase() + s.slice(1, 3).toLowerCase()
    const m1 = norm(m[1])
    const m2 = norm(m[2])
    if (MESES_PERIODO.includes(m1) && MESES_PERIODO.includes(m2)) {
      return { mesInicio: m1, mesFin: m2, anio: m[3] }
    }
  }
  const year = String(new Date().getFullYear())
  return { mesInicio: 'Feb', mesFin: 'Jul', anio: year }
}

function PeriodoForm({ initialValue, onCancel, onSaved, onShowToast }) {
  const initialParsed = parseNombrePeriodo(initialValue?.nombre)
  const [mesInicio, setMesInicio] = useState(initialParsed.mesInicio)
  const [mesFin, setMesFin] = useState(initialParsed.mesFin)
  const [anio, setAnio] = useState(initialParsed.anio)
  const [form, setForm] = useState(() => ({
    ...(initialValue || emptyForm),
    nombre: initialValue?.nombre || `${initialParsed.mesInicio}-${initialParsed.mesFin} ${initialParsed.anio}`,
  }))
  const [saving, setSaving] = useState(false)
  const [extrayendoPdf, setExtrayendoPdf] = useState(false)
  const [pdfUrl, setPdfUrl] = useState(initialValue?.enlaceResolucion || '')
  const [advertenciasPdf, setAdvertenciasPdf] = useState([])
  const pdfInputRef = useRef(null)
  const isEditing = Boolean(initialValue?.id)

  useEffect(() => {
    setForm((current) => ({ ...current, nombre: `${mesInicio}-${mesFin} ${anio}` }))
  }, [mesInicio, mesFin, anio])

  useEffect(() => {
    if (form.plazoDocenteInicio && !form.plazoDocenteFin) {
      const end = new Date(form.plazoDocenteInicio)
      end.setDate(end.getDate() + 14)
      setForm((current) => ({ ...current, plazoDocenteFin: toLocalDateTime(end) }))
    }
  }, [form.plazoDocenteInicio, form.plazoDocenteFin])

  const setField = (name, value) => setForm((current) => ({ ...current, [name]: value }))

  const aplicarDatosExtraidos = (datos) => {
    setForm((current) => ({
      ...current,
      nombre: datos.nombre || current.nombre,
      numeroResolucion: datos.numeroResolucion || current.numeroResolucion,
      fechaResolucion: datos.fechaResolucion || current.fechaResolucion,
      fechaInicioSemestre: datos.fechaInicioSemestre || current.fechaInicioSemestre,
      fechaFinSemestre: datos.fechaFinSemestre || current.fechaFinSemestre,
      fechaAdicionInicio: datos.fechaAdicionInicio || current.fechaAdicionInicio,
      fechaAdicionFin: datos.fechaAdicionFin || current.fechaAdicionFin,
      fechaCancelacionInicio: datos.fechaCancelacionInicio || current.fechaCancelacionInicio,
      fechaCancelacionFin: datos.fechaCancelacionFin || current.fechaCancelacionFin,
      plazoDocenteInicio: datos.plazoDocenteInicio ? toLocalDateTime(datos.plazoDocenteInicio) : current.plazoDocenteInicio,
      plazoDocenteFin: datos.plazoDocenteFin ? toLocalDateTime(datos.plazoDocenteFin) : current.plazoDocenteFin,
      plazoCoordinadorInicio: datos.plazoCoordinadorInicio ? toLocalDateTime(datos.plazoCoordinadorInicio) : current.plazoCoordinadorInicio,
      plazoCoordinadorFin: datos.plazoCoordinadorFin ? toLocalDateTime(datos.plazoCoordinadorFin) : current.plazoCoordinadorFin,
      enlaceResolucion: datos.enlaceResolucion || current.enlaceResolucion,
    }))
    setAdvertenciasPdf(Array.isArray(datos.advertencias) ? datos.advertencias : [])
    onShowToast('Datos extraídos del PDF. Revísalos antes de guardar.', 'success')
  }

  const handleSubirPdf = async (event) => {
    const file = event.target.files?.[0]
    event.target.value = ''
    if (!file) return
    setExtrayendoPdf(true)
    setAdvertenciasPdf([])
    try {
      const datos = await extraerPeriodoDesdePdf(file)
      aplicarDatosExtraidos(datos)
    } catch (error) {
      onShowToast(error.message || 'No se pudo leer el PDF de resolución', 'error')
    } finally {
      setExtrayendoPdf(false)
    }
  }

  const handleLeerUrlPdf = async () => {
    const limpio = pdfUrl.trim()
    if (!limpio) {
      onShowToast('Pega primero el enlace del PDF oficial de Univalle', 'error')
      return
    }
    setExtrayendoPdf(true)
    setAdvertenciasPdf([])
    try {
      const datos = await extraerPeriodoDesdeUrl(limpio)
      aplicarDatosExtraidos(datos)
    } catch (error) {
      onShowToast(error.message || 'No se pudo leer el PDF desde el enlace', 'error')
    } finally {
      setExtrayendoPdf(false)
    }
  }

  const submit = async (event) => {
    event.preventDefault()
    if (!form.plazoCoordinadorFin) {
      onShowToast('El fin del plazo de coordinadores es obligatorio', 'warning')
      return
    }
    if (form.plazoDocenteFin && new Date(form.plazoCoordinadorFin) <= new Date(form.plazoDocenteFin)) {
      onShowToast('El fin del plazo de coordinadores debe ser posterior al fin del plazo docente', 'warning')
      return
    }
    if (form.plazoCoordinadorInicio && new Date(form.plazoCoordinadorFin) <= new Date(form.plazoCoordinadorInicio)) {
      onShowToast('El fin del plazo de coordinadores debe ser posterior a su inicio', 'warning')
      return
    }
    if (!window.confirm('¿La información es correcta?')) return
    setSaving(true)
    try {
      const saved = isEditing
        ? await updatePeriodo(initialValue.id, toPayload(form))
        : await createPeriodo(toPayload(form))
      onShowToast(
        isEditing
          ? 'Período académico actualizado'
          : 'Período académico creado. Recuerde renovar las calificaciones docentes.',
        'success',
      )
      onSaved(saved)
    } catch (error) {
      onShowToast(error.message || (isEditing ? 'No se pudo actualizar el período' : 'No se pudo crear el período'), 'error')
    } finally {
      setSaving(false)
    }
  }

  return (
    <form className="periodo-form" onSubmit={submit}>
      <div
        className="periodo-pdf-import"
        style={{
          marginBottom: '1rem',
          padding: '0.85rem 1rem',
          borderRadius: '10px',
          border: '1px solid #cbd5e1',
          background: '#f8fafc',
          display: 'flex',
          flexDirection: 'column',
          gap: '0.6rem',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', fontWeight: 600, fontSize: '0.92rem', color: '#1e293b' }}>
          <FileText size={16} />
          <span>Autocompletar desde PDF de Resolución de Calendario</span>
        </div>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.5rem', alignItems: 'center' }}>
          <input
            type="url"
            placeholder="https://registro.univalle.edu.co/wp-content/uploads/...pdf"
            value={pdfUrl}
            onChange={(e) => setPdfUrl(e.target.value)}
            disabled={extrayendoPdf}
            style={{ flex: '1 1 280px', minWidth: '220px', padding: '0.45rem 0.65rem', borderRadius: '6px', border: '1px solid #cbd5e1' }}
          />
          <button
            type="button"
            className="btn-secondary"
            onClick={handleLeerUrlPdf}
            disabled={extrayendoPdf || !pdfUrl.trim()}
          >
            {extrayendoPdf ? <RefreshCw size={15} className="spin" /> : <Link2 size={15} />}
            <span>{extrayendoPdf ? 'Leyendo...' : 'Traer desde enlace'}</span>
          </button>
          <input
            ref={pdfInputRef}
            type="file"
            accept=".pdf,application/pdf"
            onChange={handleSubirPdf}
            style={{ display: 'none' }}
          />
          <button
            type="button"
            className="btn-secondary"
            onClick={() => pdfInputRef.current?.click()}
            disabled={extrayendoPdf}
          >
            <Upload size={15} />
            <span>Subir PDF</span>
          </button>
        </div>
        {advertenciasPdf.length > 0 && (
          <ul style={{ margin: 0, paddingLeft: '1.1rem', fontSize: '0.82rem', color: '#92400e' }}>
            {advertenciasPdf.map((adv, idx) => (
              <li key={idx}>{adv}</li>
            ))}
          </ul>
        )}
      </div>

      <div className="periodo-form-grid">
        <div className="periodo-form-wide" style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))', gap: '0.75rem', alignItems: 'end' }}>
          <label>
            Mes inicio *
            <select
              required
              value={mesInicio}
              onChange={(e) => setMesInicio(e.target.value)}
              style={{ background: '#111827', border: '1px solid #4b5563', borderRadius: '6px', color: '#f9fafb', padding: '.65rem' }}
            >
              {MESES_PERIODO.map((m) => <option key={m} value={m}>{m}</option>)}
            </select>
          </label>
          <label>
            Mes final *
            <select
              required
              value={mesFin}
              onChange={(e) => setMesFin(e.target.value)}
              style={{ background: '#111827', border: '1px solid #4b5563', borderRadius: '6px', color: '#f9fafb', padding: '.65rem' }}
            >
              {MESES_PERIODO.map((m) => <option key={m} value={m}>{m}</option>)}
            </select>
          </label>
          <label>
            Año *
            <select
              required
              value={anio}
              onChange={(e) => setAnio(e.target.value)}
              style={{ background: '#111827', border: '1px solid #4b5563', borderRadius: '6px', color: '#f9fafb', padding: '.65rem' }}
            >
              {!ANIOS_PERIODO.includes(anio) && <option value={anio}>{anio}</option>}
              {ANIOS_PERIODO.map((a) => <option key={a} value={a}>{a}</option>)}
            </select>
          </label>
          <label>
            Nombre resultante
            <input readOnly value={form.nombre} placeholder="Ej: Feb-Jul 2027" style={{ opacity: 0.85, fontWeight: 700 }} />
          </label>
        </div>
        <label>Número de resolución *<input required placeholder="Ej: RES-161-2026" value={form.numeroResolucion} onChange={(e) => setField('numeroResolucion', e.target.value)} /></label>
        {dateFields.map(([key, label]) => (
          <label key={key}>{label} *<input required type="date" value={form[key]} onChange={(e) => setField(key, e.target.value)} /></label>
        ))}
        <label>Inicio plazo docente *<input required type="datetime-local" value={form.plazoDocenteInicio} onChange={(e) => setField('plazoDocenteInicio', e.target.value)} /></label>
        <label>Fin plazo docente *<input required type="datetime-local" value={form.plazoDocenteFin} onChange={(e) => setField('plazoDocenteFin', e.target.value)} /></label>
        <label>Inicio plazo coordinadores (opcional)<input type="datetime-local" value={form.plazoCoordinadorInicio} onChange={(e) => setField('plazoCoordinadorInicio', e.target.value)} /></label>
        <label>
          Fin plazo coordinadores *
          <input
            required
            type="datetime-local"
            min={form.plazoDocenteFin || undefined}
            value={form.plazoCoordinadorFin}
            onChange={(e) => setField('plazoCoordinadorFin', e.target.value)}
          />
          <small style={{ color: '#94a3b8', fontSize: '0.75rem', fontWeight: 400 }}>
            Obligatorio. Debe ser posterior al fin del plazo docente.
          </small>
        </label>
        <div className="periodo-form-wide" style={{ display: 'flex', flexDirection: 'column', gap: '0.4rem' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '0.75rem', flexWrap: 'wrap' }}>
            <label htmlFor="periodo-enlace-resolucion" style={{ margin: 0 }}>
              Enlace a la resolución (opcional)
            </label>
            <a
              href={URL_CONSULTA_RESOLUCIONES}
              target="_blank"
              rel="noreferrer"
              className="btn-secondary btn-sm"
              style={{ display: 'inline-flex', alignItems: 'center', gap: '0.35rem', textDecoration: 'none', fontSize: '0.8rem', padding: '0.3rem 0.65rem' }}
            >
              <ExternalLink size={14} />
              Consultar resoluciones en Univalle
            </a>
          </div>
          <input
            id="periodo-enlace-resolucion"
            type="url"
            placeholder="Ej: https://registro.univalle.edu.co/resolucion.pdf"
            value={form.enlaceResolucion}
            onChange={(e) => setField('enlaceResolucion', e.target.value)}
          />
          <small style={{ color: '#94a3b8', fontSize: '0.78rem' }}>
            Opcional. Si el enlace aún no está disponible, puedes dejarlo vacío y agregarlo después desde el detalle del período.
          </small>
        </div>
      </div>
      <div className="periodo-form-actions">
        <button type="button" className="btn-secondary" onClick={onCancel}><X size={16} /> Cancelar</button>
        <button type="submit" className="btn-primary" disabled={saving}><Save size={16} /> {saving ? 'Guardando...' : 'Guardar período'}</button>
      </div>
    </form>
  )
}

function Dato({ etiqueta, children }) {
  return (
    <div className="periodo-dato">
      <dt>{etiqueta}</dt>
      <dd>{children}</dd>
    </div>
  )
}

function DetallePeriodo({ id, periodo, puedeGestionar, onEditar, onEliminar, onActualizarEnlace }) {
  const esVigente = periodo.estado === ESTADOS_PERIODO.VIGENTE
  const esDesactivado = periodo.estado === ESTADOS_PERIODO.DESACTIVADO
  const [editandoEnlace, setEditandoEnlace] = useState(false)
  const [nuevoEnlace, setNuevoEnlace] = useState(periodo.enlaceResolucion || '')
  const [guardandoEnlace, setGuardandoEnlace] = useState(false)

  useEffect(() => {
    setNuevoEnlace(periodo.enlaceResolucion || '')
  }, [periodo.enlaceResolucion])

  const guardarSoloEnlace = async (e) => {
    e.preventDefault()
    setGuardandoEnlace(true)
    try {
      await onActualizarEnlace(periodo, nuevoEnlace.trim())
      setEditandoEnlace(false)
    } finally {
      setGuardandoEnlace(false)
    }
  }

  return (
    <div className="periodo-detalle" id={id}>
      {puedeGestionar && esVigente && (
        <div className="periodo-detalle-acciones">
          <button type="button" className="btn-secondary" onClick={onEditar}><Edit3 size={16} /> Editar</button>
          <button type="button" className="btn-danger" onClick={onEliminar}><Trash2 size={16} /> Eliminar</button>
        </div>
      )}

      <dl className="periodo-detalle-grid">
        <Dato etiqueta="Número de resolución">{periodo.numeroResolucion}</Dato>
        <Dato etiqueta="Fecha de resolución">{formatearFecha(periodo.fechaResolucion)}</Dato>
        <Dato etiqueta="Semestre">{formatearFecha(periodo.fechaInicioSemestre)} a {formatearFecha(periodo.fechaFinSemestre)}</Dato>
        <Dato etiqueta="Adiciones y cancelaciones">{formatearFecha(periodo.fechaAdicionInicio)} a {formatearFecha(periodo.fechaAdicionFin)}</Dato>
        <Dato etiqueta="Cancelaciones">{formatearFecha(periodo.fechaCancelacionInicio)} a {formatearFecha(periodo.fechaCancelacionFin)}</Dato>
        <Dato etiqueta="Plazo docentes (hora de Bogotá)">
          {formatearFechaHora(periodo.plazoDocenteInicio)} a {formatearFechaHora(periodo.plazoDocenteFin)}
        </Dato>
        <Dato etiqueta="Plazo coordinadores (hora de Bogotá)">
          {periodo.plazoCoordinadorInicio && periodo.plazoCoordinadorFin
            ? `${formatearFechaHora(periodo.plazoCoordinadorInicio)} a ${formatearFechaHora(periodo.plazoCoordinadorFin)}`
            : 'Abierto (sin fecha de cierre)'}
        </Dato>
        <Dato etiqueta="Resolución en línea">
          {editandoEnlace ? (
            <form onSubmit={guardarSoloEnlace} style={{ display: 'flex', flexDirection: 'column', gap: '0.45rem', marginTop: '0.2rem' }}>
              <input
                type="url"
                placeholder="https://registro.univalle.edu.co/resolucion.pdf"
                value={nuevoEnlace}
                onChange={(e) => setNuevoEnlace(e.target.value)}
                disabled={guardandoEnlace}
                style={{ width: '100%', padding: '0.45rem 0.6rem', borderRadius: '6px', border: '1px solid #475569', background: '#0f172a', color: '#f8fafc', fontSize: '0.84rem' }}
              />
              <div style={{ display: 'flex', gap: '0.4rem', flexWrap: 'wrap', alignItems: 'center' }}>
                <button type="submit" className="btn-primary btn-sm" disabled={guardandoEnlace} style={{ padding: '0.3rem 0.65rem', fontSize: '0.8rem' }}>
                  <Save size={13} /> {guardandoEnlace ? 'Guardando...' : 'Guardar enlace'}
                </button>
                <button
                  type="button"
                  className="btn-secondary btn-sm"
                  disabled={guardandoEnlace}
                  onClick={() => {
                    setNuevoEnlace(periodo.enlaceResolucion || '')
                    setEditandoEnlace(false)
                  }}
                  style={{ padding: '0.3rem 0.65rem', fontSize: '0.8rem' }}
                >
                  Cancelar
                </button>
                <a
                  href={URL_CONSULTA_RESOLUCIONES}
                  target="_blank"
                  rel="noreferrer"
                  style={{ display: 'inline-flex', alignItems: 'center', gap: '0.3rem', fontSize: '0.78rem', color: '#93c5fd', marginLeft: 'auto' }}
                >
                  <ExternalLink size={13} /> Consultar en Univalle
                </a>
              </div>
            </form>
          ) : (
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem', flexWrap: 'wrap' }}>
              {periodo.enlaceResolucion ? (
                <a href={periodo.enlaceResolucion} target="_blank" rel="noreferrer" style={{ display: 'inline-flex', alignItems: 'center', gap: '0.35rem' }}>
                  <ExternalLink size={14} /> Abrir resolución
                </a>
              ) : (
                <span style={{ color: '#94a3b8' }}>Sin enlace (pendiente)</span>
              )}
              {puedeGestionar && esVigente && (
                <button
                  type="button"
                  className="btn-secondary btn-sm"
                  onClick={() => setEditandoEnlace(true)}
                  style={{ display: 'inline-flex', alignItems: 'center', gap: '0.3rem', fontSize: '0.78rem', padding: '0.22rem 0.55rem' }}
                >
                  <Link2 size={13} /> {periodo.enlaceResolucion ? 'Actualizar enlace' : 'Agregar enlace'}
                </button>
              )}
              {!periodo.enlaceResolucion && (
                <a
                  href={URL_CONSULTA_RESOLUCIONES}
                  target="_blank"
                  rel="noreferrer"
                  style={{ display: 'inline-flex', alignItems: 'center', gap: '0.3rem', fontSize: '0.78rem', color: '#93c5fd' }}
                >
                  <ExternalLink size={13} /> Consultar en Univalle
                </a>
              )}
            </div>
          )}
        </Dato>
      </dl>

      {esDesactivado && (
        <p className="periodo-nota-desactivado">Este período fue desactivado: sus plazos de docentes y coordinadores están cerrados.</p>
      )}
    </div>
  )
}

function PeriodoCard({ periodo, abierto, onToggle, puedeGestionar, onEditar, onEliminar, onActualizarEnlace }) {
  const esVigente = periodo.estado === ESTADOS_PERIODO.VIGENTE
  const detalleId = `periodo-detalle-${periodo.id}`

  return (
    <article className={`periodo-card${esVigente ? ' vigente' : ''}`}>
      <div className="periodo-card-top">
        <div>
          <span className={`periodo-status estado-${periodo.estado.toLowerCase()}`}>{ESTADO_LABELS[periodo.estado]}</span>
          <h2>{periodo.nombre}</h2>
          <p>
            Resolución {periodo.numeroResolucion} · Semestre: {formatearFecha(periodo.fechaInicioSemestre)} a {formatearFecha(periodo.fechaFinSemestre)}
          </p>
        </div>
        <button
          type="button"
          className="btn-secondary periodo-toggle"
          onClick={() => onToggle(periodo.id)}
          aria-expanded={abierto}
          aria-controls={detalleId}
        >
          {abierto ? 'Ocultar detalle' : 'Ver detalle'}
          <ChevronDown size={16} className={`periodo-chevron${abierto ? ' abierto' : ''}`} />
        </button>
      </div>

      {abierto && (
        <DetallePeriodo
          id={detalleId}
          periodo={periodo}
          puedeGestionar={puedeGestionar}
          onEditar={() => onEditar(periodo)}
          onEliminar={() => onEliminar(periodo)}
          onActualizarEnlace={onActualizarEnlace}
        />
      )}
    </article>
  )
}

export default function PeriodosView({ user, onShowToast }) {
  const [periodos, setPeriodos] = useState([])
  const [editing, setEditing] = useState(null)
  const [loading, setLoading] = useState(true)
  const [abiertos, setAbiertos] = useState([])
  const [aEliminar, setAEliminar] = useState(null)
  const [eliminando, setEliminando] = useState(false)
  const primeraCarga = useRef(true)
  const isAdmin = user?.rol === 1

  // silencioso = true: recarga sin ocultar la lista (evita parpadeo)
  const load = useCallback(async (silencioso = false) => {
    if (!silencioso) setLoading(true)
    try {
      const lista = await getPeriodos()
      setPeriodos(lista)
      // Solo la primera vez: deja desplegado el vigente
      if (primeraCarga.current) {
        primeraCarga.current = false
        const actual = lista.find((periodo) => periodo.estado === ESTADOS_PERIODO.VIGENTE)
        if (actual) setAbiertos([actual.id])
      }
    } catch (error) {
      onShowToast(error.message || 'No se pudieron cargar los períodos', 'error')
    } finally {
      if (!silencioso) setLoading(false)
    }
  }, [onShowToast])

  useEffect(() => { load() }, [load])

  const vigente = useMemo(
    () => periodos.find((periodo) => periodo.estado === ESTADOS_PERIODO.VIGENTE),
    [periodos]
  )

  const historial = useMemo(
    () => periodos.filter((periodo) => periodo.estado !== ESTADOS_PERIODO.VIGENTE),
    [periodos]
  )

  const alternarDetalle = (id) => {
    setAbiertos((actuales) => (
      actuales.includes(id) ? actuales.filter((item) => item !== id) : [...actuales, id]
    ))
  }

  const abrirDetalle = (id) => {
    setAbiertos((actuales) => (actuales.includes(id) ? actuales : [...actuales, id]))
  }

  const cancelarEliminacion = () => {
    if (eliminando) return
    setAEliminar(null)
  }

  const confirmarEliminacion = async () => {
    if (!aEliminar || eliminando) return
    const { id } = aEliminar
    setEliminando(true)
    try {
      await desactivarPeriodo(id)
    } catch {
      // Texto fijo: no se muestra el mensaje del backend. No se recarga: la pantalla no cambia.
      onShowToast('No se pudo eliminar el período', 'error')
      setAEliminar(null)
      setEliminando(false)
      return
    }
    abrirDetalle(id)
    await load(true)
    onShowToast('Período eliminado', 'success')
    setAEliminar(null)
    setEliminando(false)
  }

  const actualizarEnlacePeriodo = async (periodo, nuevoEnlace) => {
    try {
      const payload = toPayload({
        ...fromApi(periodo),
        enlaceResolucion: nuevoEnlace || null,
      })
      await updatePeriodo(periodo.id, payload)
      await load(true)
      onShowToast(
        nuevoEnlace ? 'Enlace de resolución actualizado' : 'Enlace de resolución eliminado',
        'success'
      )
    } catch (error) {
      onShowToast(error.message || 'No se pudo actualizar el enlace de la resolución', 'error')
      throw error
    }
  }

  const propsTarjeta = (periodo) => ({
    periodo,
    abierto: abiertos.includes(periodo.id),
    onToggle: alternarDetalle,
    puedeGestionar: isAdmin,
    onEditar: setEditing,
    onEliminar: setAEliminar,
    onActualizarEnlace: actualizarEnlacePeriodo,
  })

  if (editing) {
    return (
      <section className="periodos-container">
        <h1>{editing.id ? 'Editar período académico' : 'Crear período académico'}</h1>
        <PeriodoForm
          initialValue={editing.id ? fromApi(editing) : null}
          onCancel={() => setEditing(null)}
          onSaved={(saved) => {
            setEditing(null)
            if (saved?.id) abrirDetalle(saved.id)
            load()
          }}
          onShowToast={onShowToast}
        />
      </section>
    )
  }

  return (
  <div className="section-container">
    {/* Header Bar */}
    <div className="section-header">
      <div>
        <h1 className="section-title">Períodos Académicos</h1>
        <p className="section-description">
          Consulta la resolución académica actual y las históricas.
          </p>
          </div>
          {isAdmin && (
            <button className="btn-primary" onClick={() => setEditing(emptyForm)}>
              <Plus size={18} />
              <span>Nuevo período académico</span>
              </button>
            )}
            </div>

      {loading ? <p>Cargando períodos...</p> : (
        <>
          <h3 className="periodo-seccion-titulo">Período vigente</h3>
          {vigente ? (
            <>
              <div style={{
                display: 'flex',
                alignItems: 'center',
                gap: '0.6rem',
                marginBottom: '0.8rem',
                padding: '0.75rem 1rem',
                border: '1px solid #f59e0b',
                borderRadius: '8px',
                background: '#fffbeb',
                color: '#92400e',
                fontSize: '0.88rem',
              }}>
                <strong>Recordatorio:</strong>
                <span>renueve la calificación docente para este período.</span>
              </div>
              <PeriodoCard {...propsTarjeta(vigente)} />
            </>
          ) : (
            <div className="periodo-vacio">No hay período vigente</div>
          )}

          <h3 className="periodo-seccion-titulo">Historial</h3>
          {historial.length === 0 ? (
            <p className="periodo-note">No hay períodos en el historial.</p>
          ) : (
            <div className="periodos-list">
              {historial.map((periodo) => (
                <PeriodoCard key={periodo.id} {...propsTarjeta(periodo)} />
              ))}
            </div>
          )}

          {periodos.length === 0 && <p className="periodo-note">No hay períodos académicos registrados.</p>}
        </>
      )}

      <EliminarPeriodoModal
        periodo={aEliminar}
        enviando={eliminando}
        onAceptar={confirmarEliminacion}
        onCancelar={cancelarEliminacion}
      />
    </div>
  )
}