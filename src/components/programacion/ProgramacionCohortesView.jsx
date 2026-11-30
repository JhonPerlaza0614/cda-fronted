import React, { useState, useEffect, useMemo, useCallback } from 'react'
import {
  CalendarDays,
  Layers,
  Play,
  CheckCircle2,
  AlertTriangle,
  RefreshCw,
  Save,
  BookOpen,
  Sparkles,
  RotateCcw,
  TrendingUp
} from 'lucide-react'
import { getPeriodos, getProgramas, getPensumByProgram } from '../../services/academicService'
import { getCohortes, guardarCohortes, getPropuestaCohortes } from '../../services/cohortesService'
import { generarProgramacion, getProgramacion, getResumenProgramacion, getCuposConfig } from '../../services/programacionService'
import CursosProgramadosPanel from './CursosProgramadosPanel'
import AvanceProgramacionView from './AvanceProgramacionView'
import './ProgramacionCohortesView.css'

export default function ProgramacionCohortesView({ onShowToast, user, coordinadorPerfil }) {
  const rol = Number(user?.rol ?? 1)
  const isAdmin = rol === 1
  const isCoordinador = rol === 2
  const coordCode = coordinadorPerfil?.code_program || ''

  const [periodos, setPeriodos] = useState([])
  const [selectedPeriodoId, setSelectedPeriodoId] = useState('')
  const [programas, setProgramas] = useState([])
  const [selectedProgramCode, setSelectedProgramCode] = useState('')

  const [activeTab, setActiveTab] = useState(isCoordinador ? 'cursos' : 'cohortes')
  const [loading, setLoading] = useState(false)
  const [savingCohortes, setSavingCohortes] = useState(false)
  const [generating, setGenerating] = useState(false)
  const [generatingCohortes, setGeneratingCohortes] = useState(false)
  const [selectedAdmissionCodes, setSelectedAdmissionCodes] = useState([])
  const [admisionesOpen, setAdmisionesOpen] = useState(false)
  const [cohortesConfigOpen, setCohortesConfigOpen] = useState(false)
  const [cohortesLoadError, setCohortesLoadError] = useState('')
  const [advertenciaGeneracion, setAdvertenciaGeneracion] = useState('')
  const [confirmarAvanceForzado, setConfirmarAvanceForzado] = useState(false)

  // Datos del periodo actual
  const [allCohortes, setAllCohortes] = useState([])
  const [resumen, setResumen] = useState(null)
  const [cursos, setCursos] = useState([])
  // HU-059: máximo de cupos y plazo de edición para el usuario de la sesión.
  const [cuposConfig, setCuposConfig] = useState(null)
  const [cuposConfigCargando, setCuposConfigCargando] = useState(true)

  // Estado para edición de cohortes del programa seleccionado
  // Array de { semestre: number, jornada: 'DIURNA'|'NOCTURNA', numeroResolucion: string, activo: boolean, confirmada: boolean }
  const [programCohortes, setProgramCohortes] = useState([])

  // Resolución vigente obtenida del pensum del programa seleccionado (puede ser null)
  const [resolucionVigentePensum, setResolucionVigentePensum] = useState(null)

  // Estado confirmación regenerar
  const [isConfirmRegenerarOpen, setIsConfirmRegenerarOpen] = useState(false)

  // 1. Cargar períodos y programas al montar
  useEffect(() => {
    async function loadInitial() {
      setLoading(true)
      try {
        const [periodosData, programasData] = await Promise.all([
          getPeriodos(),
          getProgramas()
        ])
        setPeriodos(periodosData || [])

        // El coordinador solo trabaja con su programa.
        const programasVisibles = isCoordinador
          ? (programasData || []).filter(p => p.code_program === coordCode)
          : (programasData || [])
        setProgramas(programasVisibles)

        // Seleccionar periodo vigente por defecto
        const vigente = periodosData?.find(p => p.vigente || p.estado === 'VIGENTE')
        if (vigente) {
          setSelectedPeriodoId(String(vigente.id))
        }
        if (isCoordinador) {
          if (coordCode) setSelectedProgramCode(coordCode)
        } else if (programasData?.length > 0) {
          setSelectedProgramCode(programasData[0].code_program)
        }
      } catch (err) {
        onShowToast?.(err.message || 'Error al cargar datos iniciales', 'error')
      } finally {
        setLoading(false)
      }
    }
    loadInitial()
  }, [onShowToast, isCoordinador, coordCode])

  const selectedPeriodo = useMemo(() => {
    return periodos.find(p => String(p.id) === String(selectedPeriodoId))
  }, [periodos, selectedPeriodoId])

  const esPeriodoHistorico = Boolean(
    selectedPeriodo && !selectedPeriodo.vigente && selectedPeriodo.estado !== 'VIGENTE'
  )

  // Al cambiar a un período histórico (solo lectura), pasar a la pestaña de Cursos Programados
  useEffect(() => {
    if (esPeriodoHistorico && (activeTab === 'cohortes' || activeTab === 'generacion')) {
      setActiveTab('cursos')
    }
  }, [esPeriodoHistorico, activeTab])

  const periodoAnterior = useMemo(() => {
    if (!selectedPeriodo) return null
    const fechaActual = selectedPeriodo.fechaInicioSemestre || selectedPeriodo.fecha_inicio_semestre
    if (!fechaActual) return null

    return periodos
      .filter(periodo => {
        const fecha = periodo.fechaInicioSemestre || periodo.fecha_inicio_semestre
        return String(periodo.id) !== String(selectedPeriodoId) && fecha && fecha < fechaActual
      })
      .sort((a, b) => {
        const fechaA = a.fechaInicioSemestre || a.fecha_inicio_semestre
        const fechaB = b.fechaInicioSemestre || b.fecha_inicio_semestre
        return String(fechaB).localeCompare(String(fechaA))
      })[0] || null
  }, [periodos, selectedPeriodo, selectedPeriodoId])

  const selectedPrograma = useMemo(() => {
    return programas.find(p => p.code_program === selectedProgramCode)
  }, [programas, selectedProgramCode])

  const cursosVisibles = useMemo(() => {
    if (!isCoordinador || !coordCode) return cursos
    return cursos.filter(c => c.codeProgram === coordCode)
  }, [cursos, isCoordinador, coordCode])

  // 2. Cargar cohortes, resumen y cursos cuando cambia el periodo
  const loadPeriodoData = useCallback(async () => {
    if (!selectedPeriodoId) {
      setCohortesLoadError('')
      setCuposConfigCargando(false)
      return
    }
    setLoading(true)
    setCohortesLoadError('')
    setCuposConfigCargando(true)
    setCuposConfig(null)
    try {
      const [cohortesData, resumenData, cursosData, cuposData] = await Promise.all([
        getCohortes(selectedPeriodoId),
        getResumenProgramacion(selectedPeriodoId).catch(() => null),
        getProgramacion(
          selectedPeriodoId,
          isCoordinador && coordCode ? { codeProgram: coordCode } : {}
        ).catch(() => []),
        getCuposConfig(selectedPeriodoId).catch(() => null)
      ])
      setAllCohortes(cohortesData || [])
      setResumen(resumenData)
      setCursos(cursosData || [])
      setCuposConfig(cuposData)
    } catch (err) {
      setCohortesLoadError(err.message || 'No fue posible consultar las cohortes del período.')
      onShowToast?.(err.message || 'Error al cargar datos del período', 'error')
    } finally {
      setLoading(false)
      setCuposConfigCargando(false)
    }
  }, [selectedPeriodoId, onShowToast, isCoordinador, coordCode])

  useEffect(() => {
    loadPeriodoData()
  }, [loadPeriodoData])

  // 3a. Cargar la resolución vigente real desde el pensum cuando cambia el programa
  useEffect(() => {
    if (!selectedPrograma) {
      setResolucionVigentePensum(null)
      return
    }
    // Si el programa ya trae la resolución, la usamos directamente
    if (selectedPrograma.numero_resolucion) {
      setResolucionVigentePensum(selectedPrograma.numero_resolucion)
      return
    }
    // Fallback: consultar el pensum para extraer la resolución (datos legacy con NULL en programas)
    getPensumByProgram(selectedPrograma.code_program)
      .then(data => {
        if (Array.isArray(data) && data.length > 0) {
          const res = data.find(p => p.numeroResolucion)?.numeroResolucion || null
          setResolucionVigentePensum(res)
        } else {
          setResolucionVigentePensum(null)
        }
      })
      .catch(() => setResolucionVigentePensum(null))
  }, [selectedPrograma])

  // 3b. Sincronizar el formulario de cohortes del programa seleccionado
  useEffect(() => {
    if (!selectedPrograma) return

    const duracionDiurna = selectedPrograma.numero_semestre || 10
    const duracionNocturna = selectedPrograma.semestres_nocturna || duracionDiurna
    const jornadaProg = selectedPrograma.jornada || 'DIURNA'
    const maxSemestres = jornadaProg === 'NOCTURNA' ? duracionNocturna : duracionDiurna

    // Resolución real del pensum (puede ser null para datos legacy — el backend lo resolverá)
    const resolucionBase = resolucionVigentePensum ?? ''

    // Cohortes existentes en BD para este programa y periodo
    const existentes = allCohortes.filter(c => c.codeProgram === selectedPrograma.code_program)

    const items = []
    for (let sem = 1; sem <= maxSemestres; sem++) {
      const cohorteExistente = existentes.find(c => c.semestre === sem)
      items.push({
        semestre: sem,
        activo: Boolean(cohorteExistente),
        jornada: jornadaProg,
        numeroResolucion: cohorteExistente?.numeroResolucion ?? resolucionBase,
        confirmada: cohorteExistente?.confirmada ?? true,
        enExtincion: cohorteExistente
          ? (resolucionBase ? cohorteExistente.numeroResolucion !== resolucionBase : false)
          : false
      })
    }
    setProgramCohortes(items)
  }, [selectedPrograma, allCohortes, resolucionVigentePensum])

  // Manejadores para edición de cohortes
  const toggleSemestreActivo = (semestre) => {
    setProgramCohortes(prev => prev.map(item => {
      if (item.semestre === semestre) {
        return { ...item, activo: !item.activo }
      }
      return item
    }))
  }

  const updateCohorteField = (semestre, field, value) => {
    setProgramCohortes(prev => prev.map(item => {
      if (item.semestre === semestre) {
        const updated = { ...item, [field]: value }
        if (field === 'numeroResolucion') {
          const resRef = resolucionVigentePensum ?? selectedPrograma?.numero_resolucion ?? ''
          updated.enExtincion = resRef ? value !== resRef : false
        }
        return updated
      }
      return item
    }))
  }

  const handleGuardarCohortes = async () => {
    if (!selectedPeriodoId || !selectedPrograma) return

    const cohortesAGuardar = programCohortes
      .filter(c => c.activo)
      .map(c => ({
        semestre: c.semestre,
        jornada: selectedPrograma.jornada || 'DIURNA',
        numeroResolucion: c.numeroResolucion.trim(),
        confirmada: c.confirmada
      }))

    setSavingCohortes(true)
    try {
      await guardarCohortes(selectedPeriodoId, selectedPrograma.code_program, cohortesAGuardar)
      onShowToast?.(`Cohortes guardadas correctamente para ${selectedPrograma.name_program}`, 'success')
      await loadPeriodoData()
    } catch (err) {
      onShowToast?.(err.message || 'Error al guardar las cohortes', 'error')
    } finally {
      setSavingCohortes(false)
    }
  }

  const handleGenerarCohortes = async (forzarAvance = false) => {
    if (!selectedPeriodoId || !periodoAnterior) return
    setGeneratingCohortes(true)
    try {
      const propuestasData = await getPropuestaCohortes(
        selectedPeriodoId,
        String(periodoAnterior.id),
        forzarAvance
      )
      const advertencia = propuestasData?.find(item => item.advertenciaPeriodoAnterior)?.advertenciaPeriodoAnterior
      if (advertencia && !forzarAvance) {
        setAdvertenciaGeneracion(advertencia)
        setConfirmarAvanceForzado(false)
        return
      }

      const admisiones = new Set(selectedAdmissionCodes)
      const propuestasPorPrograma = new Map(
        (Array.isArray(propuestasData) ? propuestasData : []).map(item => [item.codeProgram, item])
      )
      const operaciones = programas.flatMap(programa => {
        const propuesta = propuestasPorPrograma.get(programa.code_program)
        const cohortesPropuestas = (propuesta?.cohortesPropuestas || [])
          .filter(cohorte => cohorte.semestre !== 1 || admisiones.has(programa.code_program))
          .map(cohorte => ({
            semestre: cohorte.semestre,
            jornada: cohorte.jornada || programa.jornada || 'DIURNA',
            numeroResolucion: cohorte.numeroResolucion || programa.numero_resolucion || '',
            confirmada: cohorte.confirmada ?? true
          }))

        if (admisiones.has(programa.code_program) && !cohortesPropuestas.some(cohorte => cohorte.semestre === 1)) {
          cohortesPropuestas.push({
            semestre: 1,
            jornada: programa.jornada || 'DIURNA',
            numeroResolucion: programa.numero_resolucion || '',
            confirmada: true
          })
        }

        return cohortesPropuestas.length > 0
          ? [{ codeProgram: programa.code_program, cohortes: cohortesPropuestas }]
          : []
      })

      if (operaciones.length === 0) {
        throw new Error('No hay cohortes para generar desde el período anterior ni programas seleccionados con admisiones.')
      }

      const resultados = await Promise.allSettled(operaciones.map(({ codeProgram, cohortes }) =>
        guardarCohortes(selectedPeriodoId, codeProgram, cohortes)
      ))
      await loadPeriodoData()
      const fallidas = resultados.filter(resultado => resultado.status === 'rejected')
      if (fallidas.length > 0) {
        const detalle = fallidas[0].reason?.message || 'Error desconocido'
        throw new Error(`No se pudieron guardar ${fallidas.length} de ${operaciones.length} programas. ${detalle}`)
      }

      setAdvertenciaGeneracion('')
      setConfirmarAvanceForzado(false)
      setAdmisionesOpen(false)
      setCohortesConfigOpen(false)
      onShowToast?.(`Cohortes generadas para ${selectedPeriodo?.nombre}.`, 'success')
    } catch (err) {
      onShowToast?.(err.message || 'Error al generar las cohortes', 'error')
    } finally {
      setGeneratingCohortes(false)
    }
  }

  // Generación de Programación (HU-045)
  const handleEjecutarGeneracion = async (sobrescribir = false) => {
    if (!selectedPeriodoId) return
    setGenerating(true)
    try {
      const res = await generarProgramacion(selectedPeriodoId, sobrescribir)
      onShowToast?.(res.mensaje || `Programación generada exitosamente con ${res.totalCursos} cursos.`, 'success')
      setIsConfirmRegenerarOpen(false)
      await loadPeriodoData()
      setActiveTab('cursos')
    } catch (err) {
      if (err.status === 409 || err.message?.includes('Requiere confirmación')) {
        setIsConfirmRegenerarOpen(true)
      } else {
        onShowToast?.(err.message || 'Error al generar la programación', 'error')
      }
    } finally {
      setGenerating(false)
    }
  }

  // Filtrado de cursos

  return (
    <div className="programacion-cohortes-container">
      {/* 1. Header con Selección de Período */}
      <div className="pc-header">
        <div>
          <h2 className="pc-title">
            {isCoordinador
              ? 'Cupos de estudiantes'
              : activeTab === 'avance'
                ? 'Avance de la Programación Académica'
                : 'Oferta de Cohortes y Programación Académica'}
          </h2>
          <p className="pc-subtitle">
            {isCoordinador
              ? 'Registre el número de cupos de estudiantes de cada materia y grupo de su programa.'
              : activeTab === 'avance'
                ? 'Consulte los cursos generados, los pendientes, los docentes sin disponibilidad y las fechas de cierre de cada ventana.'
                : 'Configure las cohortes activas por programa y genere automáticamente la oferta de cursos a partir de las mallas curriculares.'}
          </p>
        </div>

        <div className="pc-periodo-selector" title="Seleccione el período académico (vigente o histórico)">
          <span className="pc-periodo-label">Período Académico:</span>
          <div className="pc-periodo-badge-display" style={{ gap: '0.5rem' }}>
            <CalendarDays size={18} className="pc-periodo-icon" style={{ color: esPeriodoHistorico ? '#f59e0b' : '#2563eb' }} />
            {periodos.length > 0 ? (
              <select
                value={selectedPeriodoId}
                onChange={(e) => setSelectedPeriodoId(e.target.value)}
                aria-label="Seleccionar período académico"
                style={{
                  background: 'transparent',
                  border: '1px solid #cbd5e1',
                  borderRadius: '6px',
                  padding: '0.25rem 0.5rem',
                  fontSize: '0.88rem',
                  fontWeight: 600,
                  color: 'inherit',
                  cursor: 'pointer',
                  maxWidth: '280px',
                }}
              >
                {!selectedPeriodo && <option value="">-- Sin período vigente --</option>}
                {periodos.map((p) => {
                  const esVig = p.vigente || p.estado === 'VIGENTE'
                  return (
                    <option key={p.id} value={String(p.id)} style={{ color: '#0f172a', background: '#ffffff' }}>
                      {p.nombre}{p.numeroResolucion ? ` · Res. ${p.numeroResolucion}` : ''} ({esVig ? 'Vigente' : 'Histórico'})
                    </option>
                  )
                })}
              </select>
            ) : (
              <span className="pc-periodo-name">Sin períodos registrados</span>
            )}
            {selectedPeriodo && (
              <span className={`pc-badge ${!esPeriodoHistorico ? 'pc-badge-success' : 'pc-badge-neutral'}`}>
                {!esPeriodoHistorico ? 'VIGENTE' : 'HISTÓRICO · SOLO LECTURA'}
              </span>
            )}
          </div>
        </div>
      </div>

      {esPeriodoHistorico && (
        <div
          className="pc-alert pc-alert-warning"
          style={{ marginBottom: '1rem', display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '0.5rem' }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
            <AlertTriangle size={18} />
            <span>
              Estás consultando la programación histórica de <strong>{selectedPeriodo.nombre}</strong> en modo <strong>solo lectura</strong>. Puedes filtrar cursos, revisar el avance y exportar a Excel.
            </span>
          </div>
          {periodos.some(p => p.vigente || p.estado === 'VIGENTE') && (
            <button
              type="button"
              className="pc-btn pc-btn-secondary"
              style={{ padding: '0.3rem 0.7rem', fontSize: '0.8rem' }}
              onClick={() => {
                const vig = periodos.find(p => p.vigente || p.estado === 'VIGENTE')
                if (vig) setSelectedPeriodoId(String(vig.id))
              }}
            >
              Volver al período vigente
            </button>
          )}
        </div>
      )}

      {!loading && !selectedPeriodo ? (
        <div
          className="pc-panel"
          style={{
            textAlign: 'center',
            padding: '3rem 1.5rem',
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            gap: '0.75rem',
          }}
        >
          <CalendarDays size={44} style={{ color: '#64748b' }} />
          <h3 style={{ margin: 0, fontSize: '1.15rem' }}>No hay un período académico vigente</h3>
          <p style={{ margin: 0, color: '#94a3b8', maxWidth: '520px', fontSize: '0.92rem' }}>
            {isAdmin
              ? 'Para gestionar cohortes o generar una nueva programación, crea un período vigente en Períodos Académicos. También puedes seleccionar un período histórico arriba para consultarlo en modo solo lectura.'
              : 'Actualmente no existe un período académico vigente. Puedes seleccionar un período histórico arriba para consultar programaciones anteriores.'}
          </p>
        </div>
      ) : (
        <>
      {/* 2. Barra de Pestañas */}
      <div className="pc-tabs-nav">
        {!isCoordinador && !esPeriodoHistorico && (
          <button
            className={`pc-tab-btn ${activeTab === 'cohortes' ? 'active' : ''}`}
            onClick={() => setActiveTab('cohortes')}
          >
            <Layers size={18} />
            <span>1. Oferta de Cohortes por Programa</span>
          </button>
        )}

        {!isCoordinador && !esPeriodoHistorico && (
          <button
            className={`pc-tab-btn ${activeTab === 'generacion' ? 'active' : ''}`}
            onClick={() => setActiveTab('generacion')}
          >
            <Sparkles size={18} />
            <span>2. Generar Programación</span>
            {resumen && resumen.totalCursos > 0 && (
              <span className="pc-tab-counter">{resumen.totalCursos}</span>
            )}
          </button>
        )}

        <button
          className={`pc-tab-btn ${activeTab === 'cursos' ? 'active' : ''}`}
          onClick={() => setActiveTab('cursos')}
        >
          <BookOpen size={18} />
          <span>{esPeriodoHistorico ? 'Cursos Programados (Histórico)' : (isCoordinador ? 'Cupos de estudiantes' : '3. Cursos Programados')}</span>
          <span className="pc-tab-counter">{cursosVisibles.length}</span>
        </button>

        {isAdmin && (
          <button
            className={`pc-tab-btn ${activeTab === 'avance' ? 'active' : ''}`}
            onClick={() => setActiveTab('avance')}
          >
            <TrendingUp size={18} />
            <span>{esPeriodoHistorico ? 'Resumen / Avance (Histórico)' : '4. Avance del Período'}</span>
          </button>
        )}
      </div>

      {/* 3. Contenido de las Pestañas */}
      {activeTab === 'cohortes' && (
        <div className="pc-tab-content">
          {cohortesLoadError ? (
            <div className="pc-panel">
              <div className="pc-alert pc-alert-warning">
                <AlertTriangle size={18} />
                <span>No se pudo verificar si el paso 1 ya está configurado: {cohortesLoadError}</span>
              </div>
              <button
                type="button"
                className="pc-btn pc-btn-secondary"
                onClick={loadPeriodoData}
                disabled={loading}
              >
                {loading ? <RefreshCw size={16} className="pc-spin" /> : <RotateCcw size={16} />}
                <span>Reintentar consulta</span>
              </button>
            </div>
          ) : (allCohortes.length === 0 || admisionesOpen) ? (
            <div className="pc-panel pc-admissions-panel">
              <div className="pc-panel-header">
                <div>
                  <h3 className="pc-panel-title">¿Qué programas tendrán admisiones en este período?</h3>
                  <p className="pc-panel-desc">
                    Seleccione los programas que recibirán estudiantes nuevos en primer semestre.
                  </p>
                </div>
              </div>

              {periodoAnterior ? (
                <p className="pc-alert pc-alert-info">
                  Las cohortes actuales se calcularán tomando como base el período anterior
                  <strong> {periodoAnterior.nombre}</strong>.
                </p>
              ) : (
                <div className="pc-alert pc-alert-warning">
                  <AlertTriangle size={18} />
                  <span>No se encontró un período anterior con fecha de inicio. No es posible generar cohortes automáticamente.</span>
                </div>
              )}

              <div className="pc-admissions-list">
                {programas.map(programa => {
                  const jorRaw = String(programa.jornada || '').toUpperCase()
                  const esNocturna = jorRaw === 'NOCTURNA' || String(programa.code_program || '').toUpperCase().endsWith('-NOC')
                  return (
                    <label
                      className={`pc-admission-option ${selectedAdmissionCodes.includes(programa.code_program) ? 'selected' : ''}`}
                      key={programa.code_program}
                      style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '0.5rem' }}
                    >
                      <span style={{ display: 'flex', alignItems: 'center', gap: '0.55rem' }}>
                        <input
                          type="checkbox"
                          checked={selectedAdmissionCodes.includes(programa.code_program)}
                          onChange={(event) => {
                            setSelectedAdmissionCodes(previous => event.target.checked
                              ? [...previous, programa.code_program]
                              : previous.filter(code => code !== programa.code_program)
                            )
                          }}
                        />
                        <span>
                          {programa.name_program}{' '}
                          <small style={{ color: '#64748b', fontWeight: 500 }}>({programa.code_program})</small>
                        </span>
                      </span>
                      <span
                        style={{
                          fontSize: '0.72rem',
                          fontWeight: 700,
                          padding: '0.15rem 0.5rem',
                          borderRadius: '999px',
                          whiteSpace: 'nowrap',
                          backgroundColor: esNocturna ? '#312e81' : '#dbeafe',
                          color: esNocturna ? '#e0e7ff' : '#1d4ed8',
                        }}
                      >
                        {esNocturna ? 'Nocturna (NOC)' : 'Diurna (DIU)'}
                      </span>
                    </label>
                  )
                })}
              </div>

              <div className="pc-admissions-footer">
                <span className="pc-text-muted">
                  {selectedAdmissionCodes.length} programa{selectedAdmissionCodes.length === 1 ? '' : 's'} seleccionado{selectedAdmissionCodes.length === 1 ? '' : 's'}
                </span>
                <div style={{ display: 'flex', gap: '0.6rem', flexWrap: 'wrap' }}>
                  {allCohortes.length > 0 && (
                    <button
                      type="button"
                      className="pc-btn pc-btn-secondary"
                      onClick={() => setAdmisionesOpen(false)}
                      disabled={generatingCohortes}
                    >
                      Volver al resumen
                    </button>
                  )}
                  <button
                    type="button"
                    className="pc-btn pc-btn-primary pc-btn-lg"
                    onClick={() => handleGenerarCohortes()}
                    disabled={!periodoAnterior || generatingCohortes}
                  >
                    {generatingCohortes ? <RefreshCw size={18} className="pc-spin" /> : <Sparkles size={18} />}
                    <span>Generar cohortes para {selectedPeriodo?.nombre || 'el período'}</span>
                  </button>
                </div>
              </div>
            </div>
          ) : !cohortesConfigOpen ? (
            <div className="pc-panel pc-cohortes-summary">
              <div className="pc-panel-header">
                <div>
                  <h3 className="pc-panel-title">Cohortes de {selectedPeriodo?.nombre}</h3>
                  <p className="pc-panel-desc">Resumen de las cohortes activas por programa.</p>
                </div>
                <div style={{ display: 'flex', gap: '0.55rem', flexWrap: 'wrap' }}>
                  <button
                    type="button"
                    className="pc-btn pc-btn-secondary"
                    onClick={() => {
                      const conPrimerSemestre = [...new Set(
                        allCohortes.filter(c => c.semestre === 1).map(c => c.codeProgram)
                      )]
                      setSelectedAdmissionCodes(conPrimerSemestre)
                      setAdmisionesOpen(true)
                    }}
                  >
                    <Sparkles size={16} />
                    <span>Volver a admisiones</span>
                  </button>
                  <button
                    type="button"
                    className="pc-btn pc-btn-secondary"
                    onClick={() => setCohortesConfigOpen(true)}
                  >
                    <Layers size={16} />
                    <span>Gestión de cohortes</span>
                  </button>
                </div>
              </div>

              <div className="pc-table-wrapper">
                <table className="pc-table">
                  <thead>
                    <tr>
                      <th>Programa</th>
                      <th>Jornada</th>
                      <th>Semestres ofertados</th>
                    </tr>
                  </thead>
                  <tbody>
                    {programas.map(programa => {
                      const cohortesPrograma = allCohortes
                        .filter(cohorte => cohorte.codeProgram === programa.code_program)
                        .sort((a, b) => a.semestre - b.semestre)
                      if (cohortesPrograma.length === 0) return null
                      return (
                        <tr key={programa.code_program}>
                          <td>{programa.name_program}</td>
                          <td>{programa.jornada || '—'}</td>
                          <td>
                            <div className="pc-semester-tags">
                              {cohortesPrograma.map(cohorte => (
                                <span className="pc-semester-tag" key={`${programa.code_program}-${cohorte.semestre}`}>
                                  Semestre {cohorte.semestre}
                                </span>
                              ))}
                            </div>
                          </td>
                        </tr>
                      )
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          ) : (
            <div className="pc-cohortes-layout">
              <div className="pc-panel pc-program-header-panel">
                <div className="pc-panel-header">
                  <div>
                    <h3 className="pc-panel-title">Gestión de cohortes</h3>
                    <p className="pc-panel-desc">
                      Active o desactive semestres para agregar o eliminar cohortes, y edite sus resoluciones.
                    </p>
                  </div>

                  <div className="pc-actions-row">
                    <button
                      type="button"
                      className="pc-btn pc-btn-secondary"
                      onClick={() => setCohortesConfigOpen(false)}
                    >
                      Volver al resumen
                    </button>
                    <button
                      type="button"
                      className="pc-btn pc-btn-primary"
                      onClick={handleGuardarCohortes}
                      disabled={savingCohortes}
                    >
                      {savingCohortes ? <RefreshCw size={16} className="pc-spin" /> : <Save size={16} />}
                      <span>Guardar cambios</span>
                    </button>
                  </div>
                </div>

                <div className="pc-program-picker">
                  <label>Programa Académico:</label>
                  <select
                    value={selectedProgramCode}
                    onChange={(e) => setSelectedProgramCode(e.target.value)}
                    className="pc-select"
                  >
                    {programas.map(prog => (
                      <option key={prog.code_program} value={prog.code_program}>
                        {prog.code_program} - {prog.name_program}
                      </option>
                    ))}
                  </select>

                  {selectedPrograma && (
                    <div className="pc-program-meta">
                      <span><strong>Jornada:</strong> {selectedPrograma.jornada}</span>
                      <span><strong>Duración:</strong> {selectedPrograma.numero_semestre || 10} sem. diurna {selectedPrograma.semestres_nocturna ? `/ ${selectedPrograma.semestres_nocturna} nocturna` : ''}</span>
                      <span><strong>Resolución Vigente:</strong> {resolucionVigentePensum || selectedPrograma.numero_resolucion || <em className="pc-text-muted">Sin resolución (malla legacy)</em>}</span>
                    </div>
                  )}
                </div>
              </div>

              <div className="pc-semestres-grid">
                {programCohortes.map(cohorte => (
                  <div
                    key={cohorte.semestre}
                    className={`pc-semestre-card ${cohorte.activo ? 'activo' : 'inactivo'}`}
                  >
                    <div className="pc-card-header">
                      <label className="pc-toggle-label">
                        <input
                          type="checkbox"
                          checked={cohorte.activo}
                          onChange={() => toggleSemestreActivo(cohorte.semestre)}
                        />
                        <span className="pc-semestre-num">Semestre {cohorte.semestre}</span>
                      </label>
                      <span className={`pc-badge ${cohorte.activo ? 'pc-badge-success' : 'pc-badge-neutral'}`}>
                        {cohorte.activo ? 'Ofertado' : 'No ofertado'}
                      </span>
                    </div>

                    {cohorte.activo && (
                      <div className="pc-card-body">
                        <div className="pc-field-group">
                          <label>Resolución de malla:</label>
                          <input
                            type="text"
                            value={cohorte.numeroResolucion}
                            onChange={(e) => updateCohorteField(cohorte.semestre, 'numeroResolucion', e.target.value)}
                            placeholder="Ej. Res. 084 de 2021"
                            className="pc-input-sm"
                          />
                        </div>
                        <div className="pc-card-footer">
                          {cohorte.enExtincion ? (
                            <span className="pc-pill pc-pill-warning">Malla en extinción</span>
                          ) : (
                            <span className="pc-pill pc-pill-success">Malla vigente</span>
                          )}
                          <label className="pc-confirm-check">
                            <input
                              type="checkbox"
                              checked={cohorte.confirmada}
                              onChange={(e) => updateCohorteField(cohorte.semestre, 'confirmada', e.target.checked)}
                            />
                            <span>Confirmada</span>
                          </label>
                        </div>
                      </div>
                    )}
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {/* Pestaña 2: Generar Programación */}
      {activeTab === 'generacion' && (
        <div className="pc-tab-content">
          <div className="pc-generation-card">
            <div className="pc-gen-icon-bg">
              <Sparkles size={32} />
            </div>
            <h3>Generador Automático de Programación</h3>
            <p className="pc-gen-desc">
              Esta operación analiza todas las cohortes confirmadas para el período <strong>{selectedPeriodo?.nombre}</strong>,
              extrae las asignaturas obligatorias desde la malla curricular correspondiente y crea los cursos con sus grupos
              consecutivos (desde el grupo 50). Las electivas profesionales no se generan de forma automática.
            </p>

            <div className="pc-gen-stats">
              <div className="pc-stat-box">
                <span className="pc-stat-num">{allCohortes.filter(c => c.confirmada).length}</span>
                <span className="pc-stat-label">Cohortes Confirmadas</span>
              </div>
              <div className="pc-stat-box">
                <span className="pc-stat-num">{programas.length}</span>
                <span className="pc-stat-label">Programas Académicos</span>
              </div>
              <div className="pc-stat-box">
                <span className="pc-stat-num">{resumen?.totalCursos ?? cursos.length}</span>
                <span className="pc-stat-label">Cursos Actualmente Programados</span>
              </div>
            </div>

            <div className="pc-gen-action">
              <button
                type="button"
                className="pc-btn pc-btn-primary pc-btn-lg"
                onClick={() => handleEjecutarGeneracion(false)}
                disabled={generating}
              >
                {generating ? <RefreshCw size={20} className="pc-spin" /> : <Play size={20} />}
                <span>Generar Programación del Período</span>
              </button>
            </div>

            {/* Resumen detallado si existe */}
            {resumen && resumen.programas && resumen.programas.length > 0 && (
              <div className="pc-resumen-box">
                <div className="pc-resumen-header">
                  <CheckCircle2 size={20} className="pc-text-success" />
                  <h4>Resumen de Cursos Generados ({resumen.totalCursos} cursos en total)</h4>
                </div>
                <div className="pc-resumen-grid">
                  {resumen.programas.map(item => (
                    <div key={item.codeProgram} className="pc-resumen-item">
                      <span className="pc-resumen-prog">{item.nombrePrograma}</span>
                      <span className="pc-resumen-count">{item.totalCursos} cursos</span>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Pestaña 3: Cursos Programados (HU-047) */}
      {activeTab === 'cursos' && (
        <div className="pc-tab-content">
          <CursosProgramadosPanel
            cursos={cursosVisibles}
            programas={programas}
            onCambio={loadPeriodoData}
            onShowToast={onShowToast}
            periodoId={selectedPeriodoId}
            periodoNombre={selectedPeriodo?.nombre || ''}
            maxCupos={cuposConfig?.maxPorGrupo ?? 60}
            puedeEditarCupos={!esPeriodoHistorico && (cuposConfig?.puedeEditar ?? isAdmin)}
            plazoAbierto={!esPeriodoHistorico && (cuposConfig?.plazoAbierto ?? false)}
            cargandoCuposConfig={cuposConfigCargando}
            cargandoCupos={loading || cuposConfigCargando}
            puedeAjustarProgramacion={!esPeriodoHistorico && isAdmin}
          />
        </div>
      )}

      {isAdmin && activeTab === 'avance' && (
        <AvanceProgramacionView
          periodoId={selectedPeriodoId}
          onShowToast={onShowToast}
        />
      )}

      {advertenciaGeneracion && (
        <div className="pc-modal-backdrop">
          <div className="pc-modal pc-modal-sm">
            <div className="pc-modal-header">
              <div className="pc-modal-title-with-icon">
                <AlertTriangle size={22} className="pc-text-warning" />
                <h3>Período anterior con novedad</h3>
              </div>
              <button
                type="button"
                className="pc-btn-close"
                onClick={() => setAdvertenciaGeneracion('')}
                aria-label="Cerrar"
              >
                ✕
              </button>
            </div>
            <div className="pc-modal-body">
              <p>{advertenciaGeneracion}</p>
              <label className="pc-confirm-check">
                <input
                  type="checkbox"
                  checked={confirmarAvanceForzado}
                  onChange={event => setConfirmarAvanceForzado(event.target.checked)}
                />
                <span>Confirmo que deseo generar las cohortes usando este período como base.</span>
              </label>
            </div>
            <div className="pc-modal-footer">
              <button
                type="button"
                className="pc-btn pc-btn-secondary"
                onClick={() => setAdvertenciaGeneracion('')}
              >
                Cancelar
              </button>
              <button
                type="button"
                className="pc-btn pc-btn-warning"
                onClick={() => handleGenerarCohortes(true)}
                disabled={!confirmarAvanceForzado || generatingCohortes}
              >
                {generatingCohortes ? <RefreshCw size={16} className="pc-spin" /> : <Sparkles size={16} />}
                <span>Confirmar y generar</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal: Confirmación de Regenerar Programación */}
      {isConfirmRegenerarOpen && (
        <div className="pc-modal-backdrop">
          <div className="pc-modal pc-modal-sm">
            <div className="pc-modal-header">
              <div className="pc-modal-title-with-icon">
                <AlertTriangle size={24} className="pc-text-warning" />
                <h3>Regenerar Programación</h3>
              </div>
              <button
                type="button"
                className="pc-btn-close"
                onClick={() => setIsConfirmRegenerarOpen(false)}
              >
                ✕
              </button>
            </div>

            <div className="pc-modal-body">
              <p>
                Ya existe una programación generada para el período <strong>{selectedPeriodo?.nombre}</strong>.
              </p>
              <p>
                Al volver a generar, <strong>se conservarán los docentes asignados, los cursos excluidos con su
                justificación y los grupos</strong> de los cursos que sigan ofertándose. Los cursos nuevos se agregan al
                final de la serie de su asignatura. Los que ya no estén en la oferta no se borran: quedan marcados como
                «Requiere revisión».
              </p>
              <p className="pc-text-muted">
                ¿Desea sobrescribir la programación actual?
              </p>
            </div>

            <div className="pc-modal-footer">
              <button
                type="button"
                className="pc-btn pc-btn-secondary"
                onClick={() => setIsConfirmRegenerarOpen(false)}
              >
                Cancelar
              </button>
              <button
                type="button"
                className="pc-btn pc-btn-warning"
                onClick={() => handleEjecutarGeneracion(true)}
                disabled={generating}
              >
                {generating ? <RefreshCw size={16} className="pc-spin" /> : <Play size={16} />}
                <span>Confirmar y Regenerar</span>
              </button>
            </div>
          </div>
        </div>
      )}
        </>
      )}
    </div>
  )
}
