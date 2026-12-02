import React, { useEffect, useMemo, useState } from 'react'
import {
  AlertTriangle,
  ArrowRight,
  Ban,
  Check,
  Download,
  FileSpreadsheet,
  Filter,
  Pencil,
  Plus,
  RefreshCw,
  RotateCcw,
  Search,
  Trash2,
  UserX,
  X
} from 'lucide-react'
import {
  actualizarCupos,
  confirmarRevisionCurso,
  crearCursoManual,
  descargarProgramacionExcel,
  eliminarCursoProgramado,
  excluirCurso,
  getVistaPreviaExclusion,
  reactivarCurso
} from '../../services/programacionService'
import { getAsignaturas } from '../../services/academicService'
import { formatearFechaHora } from '../../utils/formatoFechas'

const MAX_JUSTIFICACION = 500
const MSG_JUSTIFICACION_OBLIGATORIA = 'La justificación es obligatoria'
const MSG_CUPO_INVALIDO = 'Debe ingresar un número de cupos válido'
const MSG_CUPOS_GUARDADOS = 'Cupos de estudiantes registrados correctamente'
const MSG_ERROR_CUPOS = 'No se pudo registrar la información de cupos. Intente de nuevo'
const MSG_PLAZO_CERRADO = 'El plazo de edición ya cerró'

// Clasificación de electivas programadas en el período (se limpian automáticamente al cambiar de período)
const esComplementaria = (curso) => String(curso?.codigoEspacio || '').toUpperCase() === 'COMPLEMENTARIA'
const esComplementariaPrimerSemestre = (curso) => {
  const cod = String(curso?.codigoEspacio || '').trim().toUpperCase()
  return cod === 'ELE-PROF-COMPLEMENTARIA' || cod === 'ELE-COMPLEMENTARIA' || cod.startsWith('ELE-COMPLEMENTARIA-')
}
const esElectivaProfesional = (curso) => {
  const cod = String(curso?.codigoEspacio || '').toUpperCase()
  return cod.startsWith('ELE-PROF-') && cod !== 'ELE-PROF-COMPLEMENTARIA'
}
const esElectiva = (curso) => esComplementaria(curso) || esComplementariaPrimerSemestre(curso) || esElectivaProfesional(curso)

/**
 * HU-047: submódulo 3 «Cursos Programados».
 * Consolida los cursos del periodo con filtros, resalta los que requieren revisión y permite excluir
 * (con vista previa de grupos) o reactivar un curso. No hay forma de agregar cursos (criterio 3).
 */
export default function CursosProgramadosPanel({
  cursos,
  programas,
  onCambio,
  onShowToast,
  periodoId,
  periodoNombre = '',
  maxCupos = 60,
  puedeEditarCupos = true,
  plazoAbierto = true,
  cargandoCuposConfig = false,
  cargandoCupos = false,
  puedeAjustarProgramacion = true
}) {
  const [busqueda, setBusqueda] = useState('')
  const [filtroPrograma, setFiltroPrograma] = useState('')
  const [filtroAsignatura, setFiltroAsignatura] = useState('')
  const [filtroJornada, setFiltroJornada] = useState('')
  const [filtroTipo, setFiltroTipo] = useState('')

  // Modal de ajuste: { tipo: 'excluir' | 'reactivar', curso, vistaPrevia }
  const [ajuste, setAjuste] = useState(null)
  const [justificacion, setJustificacion] = useState('')
  const [errorAjuste, setErrorAjuste] = useState(null)
  const [cargandoAjuste, setCargandoAjuste] = useState(false)
  const [guardando, setGuardando] = useState(false)
  const [confirmarDocente, setConfirmarDocente] = useState(false)

  // HU-059: edición de cupos y paginación (10 o 20 por página)
  const [cuposEditados, setCuposEditados] = useState({})
  const [erroresCupos, setErroresCupos] = useState({})
  const [filaEditando, setFilaEditando] = useState(null)
  const [guardandoCupos, setGuardandoCupos] = useState(false)
  const [pageSize, setPageSize] = useState(10)
  const [paginaActual, setPaginaActual] = useState(1)

  // Modal de curso manual (agrega materia extra o grupo consecutivo sin alterar la malla)
  const [modalManual, setModalManual] = useState(null)
  const [catalogoAsig, setCatalogoAsig] = useState([])
  const [cargandoCatalogo, setCargandoCatalogo] = useState(false)
  const [busquedaAsigManual, setBusquedaAsigManual] = useState('')
  const [guardandoManual, setGuardandoManual] = useState(false)
  const [errorManual, setErrorManual] = useState(null)
  const [eliminandoId, setEliminandoId] = useState(null)
  const [confirmandoRevId, setConfirmandoRevId] = useState(null)
  const [ultimoCursoCreado, setUltimoCursoCreado] = useState(null)

  const abrirModalManual = async () => {
    const progInicial = filtroPrograma || (programas[0]?.code_program ?? '')
    const infoProg = programas.find((p) => p.code_program === progInicial)
    const jornadaInicial = infoProg?.jornada === 'NOCTURNA' || progInicial.endsWith('-NOC') ? 'NOCTURNA' : 'DIURNA'
    setModalManual({
      codeProgram: progInicial,
      semestre: 1,
      jornada: jornadaInicial,
      codeCourse: '',
      cupos: '',
      justificacion: ''
    })
    setBusquedaAsigManual('')
    setErrorManual(null)
    if (catalogoAsig.length === 0) {
      setCargandoCatalogo(true)
      try {
        const lista = await getAsignaturas()
        const activas = (Array.isArray(lista) ? lista : []).filter((a) => a.activo !== false)
        setCatalogoAsig(activas)
      } catch (err) {
        setErrorManual(err.message || 'No se pudo cargar el catálogo de asignaturas')
      } finally {
        setCargandoCatalogo(false)
      }
    }
  }

  const handleGuardarCursoManual = async (e) => {
    e.preventDefault()
    if (!modalManual || !periodoId) return
    if (!modalManual.codeProgram) {
      setErrorManual('Seleccione un programa académico')
      return
    }
    if (!modalManual.codeCourse) {
      setErrorManual('Seleccione una asignatura del catálogo')
      return
    }
    if (modalManual.cupos !== '') {
      const c = Number(modalManual.cupos)
      if (!Number.isInteger(c) || c < 1 || c > maxCupos) {
        setErrorManual(`Los cupos deben ser un número entero entre 1 y ${maxCupos}`)
        return
      }
    }
    setGuardandoManual(true)
    setErrorManual(null)
    try {
      const creado = await crearCursoManual({
        periodoId,
        codeProgram: modalManual.codeProgram,
        codeCourse: modalManual.codeCourse,
        semestre: modalManual.semestre,
        jornada: modalManual.jornada,
        cupos: modalManual.cupos,
        justificacion: modalManual.justificacion
      })
      const codigoGrupo = creado?.codigoCurso || `${modalManual.codeCourse}-${creado?.grupo ?? 50}`
      onShowToast?.(
        `Curso ${codigoGrupo} agregado. Ya aparece en Asignación Docente para designar profesor.`,
        'success'
      )
      setUltimoCursoCreado({
        codigoGrupo,
        nombre: creado?.nombreAsignatura || modalManual.codeCourse,
        programa: modalManual.codeProgram,
        semestre: modalManual.semestre
      })
      // Filtrar por el curso recién creado para que sea visible de inmediato sin buscarlo en la última página
      setFiltroPrograma('')
      setFiltroAsignatura('')
      setFiltroJornada('')
      setFiltroTipo('')
      setBusqueda(codigoGrupo)
      setPaginaActual(1)
      setModalManual(null)
      await onCambio?.()
    } catch (err) {
      setErrorManual(err.message || 'No se pudo agregar el curso manual')
    } finally {
      setGuardandoManual(false)
    }
  }

  const handleEliminarCurso = async (curso) => {
    const etiqueta = curso.codigoCurso || `${curso.codeCourse}${curso.grupo ? `-${curso.grupo}` : ''}`
    const ok = window.confirm(
      `¿Eliminar definitivamente el curso ${etiqueta} (${curso.nombreAsignatura}) de la programación?\n\nEsta acción lo borra de la base de datos y renumera los grupos restantes.`
    )
    if (!ok) return
    setEliminandoId(curso.id)
    try {
      await eliminarCursoProgramado(curso.id)
      onShowToast?.(`Curso ${etiqueta} eliminado de la programación`, 'info')
      await onCambio?.()
    } catch (err) {
      onShowToast?.(err.message || 'No se pudo eliminar el curso', 'error')
    } finally {
      setEliminandoId(null)
    }
  }

  const handleConfirmarRevision = async (curso) => {
    const etiqueta = curso.codigoCurso || `${curso.codeCourse}${curso.grupo ? `-${curso.grupo}` : ''}`
    setConfirmandoRevId(curso.id)
    try {
      await confirmarRevisionCurso(curso.id)
      onShowToast?.(`Revisión confirmada para ${etiqueta}`, 'success')
      await onCambio?.()
    } catch (err) {
      onShowToast?.(err.message || 'No se pudo confirmar la revisión del curso', 'error')
    } finally {
      setConfirmandoRevId(null)
    }
  }

  // Exportación a Excel
  const [mostrarModalExportar, setMostrarModalExportar] = useState(false)
  const [confirmacionChecked, setConfirmacionChecked] = useState(true)
  const [exportando, setExportando] = useState(false)

  const handleExportarExcel = async () => {
    if (!periodoId || exportando) return
    setExportando(true)
    try {
      const { blob, filename } = await descargarProgramacionExcel(periodoId, filtroPrograma)
      const url = URL.createObjectURL(blob)
      const enlace = document.createElement('a')
      enlace.href = url
      enlace.download = filename || `programacion-academica-${periodoId}.xlsx`
      enlace.style.display = 'none'
      document.body.appendChild(enlace)
      enlace.click()
      enlace.remove()
      setTimeout(() => URL.revokeObjectURL(url), 0)
      setMostrarModalExportar(false)
      setConfirmacionChecked(false)
      onShowToast?.('Programación académica exportada exitosamente a Excel', 'success')
    } catch (err) {
      onShowToast?.(err.message || 'No se pudo exportar la programación académica', 'error')
    } finally {
      setExportando(false)
    }
  }

  // Sincroniza el formulario con los cupos persistidos cuando el padre recarga los cursos.
  useEffect(() => {
    const siguiente = {}
    for (const c of cursos) {
      siguiente[c.id] = c.cupos != null ? String(c.cupos) : ''
    }
    setCuposEditados(siguiente)
    setErroresCupos({})
    setFilaEditando(null)
  }, [cursos])

  const valorCupo = (curso) => {
    const valor = cuposEditados[curso.id]
    if (valor !== undefined) return valor
    return curso.cupos != null ? String(curso.cupos) : ''
  }

  const validarFilaCupos = (curso) => {
    const raw = String(valorCupo(curso)).trim()
    if (raw === '') {
      setErroresCupos((prev) => ({ ...prev, [curso.id]: MSG_CUPO_INVALIDO }))
      return null
    }
    const numero = Number(raw)
    if (!Number.isInteger(numero) || numero <= 0) {
      setErroresCupos((prev) => ({ ...prev, [curso.id]: MSG_CUPO_INVALIDO }))
      return null
    }
    if (numero > maxCupos) {
      setErroresCupos((prev) => ({
        ...prev,
        [curso.id]: `El número de cupos no puede superar el máximo permitido (${maxCupos})`
      }))
      return null
    }
    setErroresCupos((prev) => {
      if (!prev[curso.id]) return prev
      const siguiente = { ...prev }
      delete siguiente[curso.id]
      return siguiente
    })
    return numero
  }

  const guardarFilaCupos = async (curso) => {
    if (!periodoId || guardandoCupos) return
    const numero = validarFilaCupos(curso)
    if (numero == null) return
    if (numero === curso.cupos) {
      setFilaEditando(null)
      return
    }
    setGuardandoCupos(true)
    try {
      await actualizarCupos(periodoId, [{ cursoId: curso.id, cupos: numero }])
      onShowToast?.(MSG_CUPOS_GUARDADOS, 'success')
      setFilaEditando(null)
      await onCambio?.()
    } catch (err) {
      onShowToast?.(err.message || MSG_ERROR_CUPOS, 'error')
    } finally {
      setGuardandoCupos(false)
    }
  }

  const toggleFilaCupos = (curso) => {
    if (!puedeEditarCupos || guardandoCupos) return
    if (filaEditando != null && filaEditando !== curso.id) return
    if (filaEditando === curso.id) {
      guardarFilaCupos(curso)
      return
    }
    setFilaEditando(curso.id)
  }

  const cuposModificados = useMemo(() => {
    return cursos.filter((c) => {
      if (c.estado === 'EXCLUIDO') return false
      const actual = c.cupos != null ? String(c.cupos) : ''
      const editado = cuposEditados[c.id]
      return editado !== undefined && String(editado).trim() !== actual
    })
  }, [cursos, cuposEditados])

  const guardarTodosCupos = async () => {
    if (!periodoId || guardandoCupos || !puedeEditarCupos) return
    if (cuposModificados.length === 0) {
      onShowToast?.('No hay cambios de cupos por guardar.', 'info')
      return
    }
    const items = []
    let hayError = false
    for (const c of cuposModificados) {
      const numero = validarFilaCupos(c)
      if (numero == null) {
        hayError = true
      } else {
        items.push({ cursoId: c.id, cupos: numero })
      }
    }
    if (hayError || items.length === 0) {
      onShowToast?.('Revisa los cupos con error antes de guardar.', 'warning')
      return
    }
    setGuardandoCupos(true)
    try {
      await actualizarCupos(periodoId, items)
      onShowToast?.(`${MSG_CUPOS_GUARDADOS} (${items.length} ${items.length === 1 ? 'grupo' : 'grupos'})`, 'success')
      setFilaEditando(null)
      await onCambio?.()
    } catch (err) {
      onShowToast?.(err.message || MSG_ERROR_CUPOS, 'error')
    } finally {
      setGuardandoCupos(false)
    }
  }

  const asignaturas = useMemo(() => {
    const mapa = new Map()
    for (const c of cursos) {
      if (!mapa.has(c.codeCourse)) mapa.set(c.codeCourse, c.nombreAsignatura)
    }
    return [...mapa.entries()].sort((a, b) => a[1].localeCompare(b[1], 'es'))
  }, [cursos])

  const filtrados = useMemo(() => {
    const q = busqueda.toLowerCase().trim()
    const lista = cursos.filter((c) => {
      if (filtroPrograma && c.codeProgram !== filtroPrograma) return false
      if (filtroAsignatura && c.codeCourse !== filtroAsignatura) return false
      if (filtroJornada && c.jornada !== filtroJornada) return false
      if (filtroTipo === 'OBLIGATORIAS' && esElectiva(c)) return false
      if (filtroTipo === 'ELECTIVAS' && !esElectiva(c)) return false
      if (filtroTipo === 'PROFESIONALES' && !esElectivaProfesional(c)) return false
      if (filtroTipo === 'COMPLEMENTARIAS' && !esComplementaria(c) && !esComplementariaPrimerSemestre(c)) return false
      if (!q) return true
      return (
        c.codeCourse?.toLowerCase().includes(q) ||
        c.codigoCurso?.toLowerCase().includes(q) ||
        c.nombreAsignatura?.toLowerCase().includes(q) ||
        c.nombrePrograma?.toLowerCase().includes(q) ||
        c.nombreEspacio?.toLowerCase().includes(q) ||
        c.codigoEspacio?.toLowerCase().includes(q)
      )
    })
    // Las complementarias propuestas van al final del consolidado (el orden del resto no cambia)
    return [...lista.filter((c) => !esComplementaria(c)), ...lista.filter(esComplementaria)]
  }, [cursos, busqueda, filtroPrograma, filtroAsignatura, filtroJornada, filtroTipo])

  const totalRevision = cursos.filter((c) => c.requiereRevision).length
  const totalExcluidos = cursos.filter((c) => c.estado === 'EXCLUIDO').length

  useEffect(() => {
    setPaginaActual(1)
  }, [busqueda, filtroPrograma, filtroAsignatura, filtroJornada, filtroTipo, pageSize])

  const totalPaginas = Math.max(1, Math.ceil(filtrados.length / pageSize))
  const paginaSegura = Math.min(paginaActual, totalPaginas)
  const inicioPagina = (paginaSegura - 1) * pageSize
  const cursosPaginados = useMemo(
    () => filtrados.slice(inicioPagina, inicioPagina + pageSize),
    [filtrados, inicioPagina, pageSize]
  )

  const cerrarAjuste = () => {
    setAjuste(null)
    setJustificacion('')
    setErrorAjuste(null)
    setConfirmarDocente(false)
  }

  const abrirExclusion = async (curso) => {
    setAjuste({ tipo: 'excluir', curso, vistaPrevia: null })
    setJustificacion('')
    setErrorAjuste(null)
    setCargandoAjuste(true)
    try {
      const vistaPrevia = await getVistaPreviaExclusion(curso.id)
      setAjuste({ tipo: 'excluir', curso, vistaPrevia })
    } catch (err) {
      setErrorAjuste(err.message || 'No se pudo cargar la vista previa')
    } finally {
      setCargandoAjuste(false)
    }
  }

  const abrirReactivacion = (curso) => {
    const activos = cursos.filter(
      (c) => c.codeCourse === curso.codeCourse && c.estado !== 'EXCLUIDO' && c.grupo != null,
    )
    const siguiente = activos.length ? Math.max(...activos.map((c) => c.grupo)) + 1 : 50
    setAjuste({ tipo: 'reactivar', curso, grupoEstimado: siguiente })
    setJustificacion('')
    setErrorAjuste(null)
  }

  const validar = () => {
    const texto = justificacion.trim()
    if (!texto) {
      setErrorAjuste(MSG_JUSTIFICACION_OBLIGATORIA)
      return null
    }
    return texto
  }

  const confirmar = () => {
    const texto = validar()
    if (!texto) return
    // Si el curso tiene docente, se avisa antes de quitar la asignación (decisión 2026-11-06).
    if (ajuste.tipo === 'excluir' && ajuste.vistaPrevia?.tieneDocente && !confirmarDocente) {
      setConfirmarDocente(true)
      return
    }
    aplicar(texto)
  }

  const aplicar = async (texto) => {
    setGuardando(true)
    setErrorAjuste(null)
    try {
      if (ajuste.tipo === 'excluir') {
        await excluirCurso(ajuste.curso.id, texto)
        onShowToast?.(`Grupo ${ajuste.curso.grupo} de ${ajuste.curso.nombreAsignatura} excluido`, 'success')
      } else {
        const r = await reactivarCurso(ajuste.curso.id, texto)
        const nuevo = r?.cursos?.find((g) => g.id === ajuste.curso.id)?.grupoDespues
        onShowToast?.(
          `Curso de ${ajuste.curso.nombreAsignatura} reactivado${nuevo ? ` como grupo ${nuevo}` : ''}`,
          'success',
        )
      }
      cerrarAjuste()
      await onCambio?.()
    } catch (err) {
      setConfirmarDocente(false)
      setErrorAjuste(err.message || 'No se pudo guardar el ajuste')
    } finally {
      setGuardando(false)
    }
  }

  // ------------------------------------------------------------------ HU-059

  const cambiarCupo = (cursoId, value) => {
    if (!puedeEditarCupos) return
    if (value !== '' && !/^\d*$/.test(value)) return
    setCuposEditados((prev) => ({ ...prev, [cursoId]: value }))
    setErroresCupos((prev) => {
      if (!prev[cursoId]) return prev
      const siguiente = { ...prev }
      delete siguiente[cursoId]
      return siguiente
    })
  }

  return (
    <div className="pc-panel">
      <div className="pc-filters-bar">
        <div className="pc-filters-top">
          <div className="pc-search-box">
            <Search size={16} className="pc-search-icon" />
            <input
              type="text"
              placeholder="Buscar por código, curso, materia o carrera..."
              value={busqueda}
              onChange={(e) => setBusqueda(e.target.value)}
              className="pc-input"
            />
          </div>

          {puedeAjustarProgramacion && periodoId && (
            <button
              type="button"
              className="pc-btn pc-btn-primary"
              onClick={abrirModalManual}
              title="Agregar un curso puntual o abrir un nuevo grupo consecutivo sin modificar la malla"
            >
              <Plus size={16} />
              <span>Agregar curso manual</span>
            </button>
          )}

          <button
            type="button"
            className="pc-btn pc-btn-success pc-btn-exportar"
            onClick={() => {
              setConfirmacionChecked(false)
              setMostrarModalExportar(true)
            }}
            disabled={!periodoId || cursos.length === 0 || exportando}
            title="Exportar programación académica oficial a Excel"
          >
            {exportando ? (
              <RefreshCw size={16} className="pc-spin" />
            ) : (
              <FileSpreadsheet size={16} />
            )}
            <span>Exportar Excel</span>
          </button>
        </div>

        <div className="pc-filter-group">
          <Filter size={16} className="pc-filter-icon" />
          <select
            value={filtroPrograma}
            onChange={(e) => setFiltroPrograma(e.target.value)}
            className="pc-select pc-filter-select"
            aria-label="Filtrar por programa"
          >
            <option value="">Todos los programas</option>
            {programas.map((p) => (
              <option key={p.code_program} value={p.code_program}>
                {p.name_program}
              </option>
            ))}
          </select>

          <select
            value={filtroAsignatura}
            onChange={(e) => setFiltroAsignatura(e.target.value)}
            className="pc-select pc-filter-select"
            aria-label="Filtrar por asignatura"
          >
            <option value="">Todas las asignaturas</option>
            {asignaturas.map(([codigo, nombre]) => (
              <option key={codigo} value={codigo}>
                {codigo} - {nombre}
              </option>
            ))}
          </select>

          <select
            value={filtroJornada}
            onChange={(e) => setFiltroJornada(e.target.value)}
            className="pc-select pc-filter-select"
            aria-label="Filtrar por jornada"
          >
            <option value="">Todas las jornadas</option>
            <option value="DIURNA">Diurna</option>
            <option value="NOCTURNA">Nocturna</option>
          </select>

          <select
            value={filtroTipo}
            onChange={(e) => setFiltroTipo(e.target.value)}
            className="pc-select pc-filter-select"
            aria-label="Filtrar por tipo de curso"
          >
            <option value="">Todos los tipos</option>
            <option value="OBLIGATORIAS">Obligatorias</option>
            <option value="ELECTIVAS">Todas las electivas</option>
            <option value="PROFESIONALES">Electivas profesionales</option>
            <option value="COMPLEMENTARIAS">Electivas complementarias</option>
          </select>
        </div>
      </div>

      {ultimoCursoCreado && (
        <div
          className="pc-alert pc-alert-info"
          role="status"
          style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '0.75rem', flexWrap: 'wrap' }}
        >
          <span>
            <strong>Curso {ultimoCursoCreado.codigoGrupo}</strong> ({ultimoCursoCreado.nombre}, {ultimoCursoCreado.programa} Sem {ultimoCursoCreado.semestre}) agregado. Ya está disponible en <strong>Asignación Docente</strong> para designar profesor.
          </span>
          <button
            type="button"
            className="pc-btn pc-btn-secondary pc-btn-sm"
            onClick={() => {
              setUltimoCursoCreado(null)
              setBusqueda('')
            }}
          >
            Ver todos los cursos
          </button>
        </div>
      )}

      {!cargandoCuposConfig && !puedeEditarCupos && !plazoAbierto && (
        <div className="pc-alert pc-alert-warning" role="status">
          <AlertTriangle size={18} />
          <span>{MSG_PLAZO_CERRADO}</span>
        </div>
      )}

      {cargandoCupos && (
        <div className="pc-alert pc-alert-info" role="status" aria-live="polite">
          <RefreshCw size={18} className="pc-spin" />
          <span>Cargando cupos por curso</span>
        </div>
      )}

      {(totalRevision > 0 || totalExcluidos > 0) && (
        <div className="pc-ajuste-resumen">
          {totalRevision > 0 && (
            <span className="pc-badge pc-badge-revision">
              <AlertTriangle size={13} /> {totalRevision} {totalRevision === 1 ? 'curso requiere' : 'cursos requieren'} revisión
            </span>
          )}
          {totalExcluidos > 0 && (
            <span className="pc-badge pc-badge-excluido">
              <Ban size={13} /> {totalExcluidos} {totalExcluidos === 1 ? 'curso excluido' : 'cursos excluidos'}
            </span>
          )}
        </div>
      )}

      {/* Barra superior: aviso de cupos máximos + paginación 10/20 + botón Guardar cupos */}
      <div
        className="pc-cupos-actions-bar"
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          flexWrap: 'wrap',
          gap: '0.75rem',
          marginBottom: '0.75rem',
          padding: '0.65rem 0.9rem',
          background: '#f8fafc',
          border: '1px solid #e2e8f0',
          borderRadius: '8px'
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem', flexWrap: 'wrap' }}>
          {puedeEditarCupos && (
            <span className="pc-text-muted" style={{ fontSize: '0.84rem', fontWeight: 500 }}>
              Máximo permitido: <strong>{maxCupos}</strong> cupos por grupo.
            </span>
          )}
          <label style={{ display: 'inline-flex', alignItems: 'center', gap: '0.4rem', fontSize: '0.84rem', color: '#475569' }}>
            <span>Mostrar</span>
            <select
              value={pageSize}
              onChange={(e) => setPageSize(Number(e.target.value))}
              className="pc-select-sm"
              aria-label="Cursos por página"
            >
              <option value={10}>10</option>
              <option value={20}>20</option>
            </select>
            <span>por página ({filtrados.length} total)</span>
          </label>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap' }}>
          {puedeEditarCupos && (
            <button
              type="button"
              className="pc-btn pc-btn-primary pc-btn-sm"
              onClick={guardarTodosCupos}
              disabled={guardandoCupos || cuposModificados.length === 0}
            >
              {guardandoCupos ? <RefreshCw size={14} className="pc-spin" /> : <Check size={14} />}
              <span>Guardar cupos{cuposModificados.length > 0 ? ` (${cuposModificados.length})` : ''}</span>
            </button>
          )}
        </div>
      </div>

      <div className="pc-table-wrapper">
        <table className="pc-table">
          <thead>
            <tr>
              <th>Grupo</th>
              <th>Asignatura</th>
              <th>Semestre</th>
              <th>Jornada</th>
              <th>Créditos</th>
              <th>Programa</th>
              <th>Resolución</th>
              <th>Docente</th>
              <th>Cupos</th>
              <th>Estado</th>
              {(puedeAjustarProgramacion || puedeEditarCupos) && <th>Acciones</th>}
            </tr>
          </thead>
          <tbody>
            {filtrados.length === 0 ? (
              <tr>
                <td colSpan={(puedeAjustarProgramacion || puedeEditarCupos) ? 11 : 10} className="pc-empty-cell">
                  {cargandoCupos
                    ? null
                    : cursos.length === 0
                      ? 'No hay cursos para mostrar. Vaya a la pestaña "Generar Programación" si aún no ha generado la oferta.'
                      : 'Sin resultados'}
                </td>
              </tr>
            ) : (
              cursosPaginados.map((curso) => {
                const excluido = curso.estado === 'EXCLUIDO'
                return (
                  <tr
                    key={curso.id}
                    className={excluido ? 'pc-row-excluido' : curso.requiereRevision ? 'pc-row-revision' : ''}
                  >
                    <td>
                      {/* Solo el número de grupo (decisión 2026-11-06); el curso se sigue identificando por su id */}
                      {excluido || curso.grupo == null ? (
                        <span className="pc-text-muted" aria-label="Sin grupo">—</span>
                      ) : (
                        <span className="pc-grupo-badge">{curso.grupo}</span>
                      )}
                    </td>
                    <td>
                      <strong>{curso.nombreAsignatura}</strong>
                      {esComplementaria(curso) && (
                        <div><span className="pc-badge pc-badge-purple">Electiva complementaria general</span></div>
                      )}
                      {esComplementariaPrimerSemestre(curso) && (
                        <div><span className="pc-badge pc-badge-purple">Electiva complementaria (1.º sem)</span></div>
                      )}
                      {esElectivaProfesional(curso) && (
                        <div><span className="pc-badge pc-badge-blue">{curso.nombreEspacio || 'Electiva Profesional'}</span></div>
                      )}
                      {curso.requiereRevision && (
                        <div className="pc-revision-motivo">
                          <AlertTriangle size={12} /> {curso.motivoRevision}
                        </div>
                      )}
                      {excluido && (
                        <div className="pc-exclusion-detalle">
                          <span>Justificación: {curso.justificacionExclusion}</span>
                          <span className="pc-text-muted">
                            {curso.excluidoPor} · {formatearFechaHora(curso.fechaExclusion, '')}
                          </span>
                        </div>
                      )}
                    </td>
                    <td>
                      {esComplementaria(curso)
                        ? <span className="pc-text-muted" title="No pertenece a un semestre de la malla">—</span>
                        : `${curso.semestre}º`}
                    </td>
                    <td>
                      <span className={`pc-badge ${curso.jornada === 'NOCTURNA' ? 'pc-badge-purple' : 'pc-badge-blue'}`}>
                        {curso.jornada}
                      </span>
                    </td>
                    <td>{curso.credits}</td>
                    <td>{curso.nombrePrograma}</td>
                    <td><small className="pc-text-muted">{curso.numeroResolucion}</small></td>
                    <td>
                      {curso.nombreDocente ? (
                        <span className="pc-docente-assigned">{curso.nombreDocente}</span>
                      ) : (
                        <span className="pc-text-muted">Sin docente asignado</span>
                      )}
                    </td>
                    <td>
                      {excluido ? (
                        <span className="pc-text-muted" aria-label="No aplica">—</span>
                      ) : puedeEditarCupos ? (
                        <div className="pc-cupos-cell">
                          <input
                            type="text"
                            inputMode="numeric"
                            pattern="[0-9]*"
                            className={`pc-input pc-input-cupos ${erroresCupos[curso.id] ? 'pc-input-error' : ''}`}
                            value={valorCupo(curso)}
                            onChange={(e) => cambiarCupo(curso.id, e.target.value)}
                            disabled={guardandoCupos}
                            placeholder={`1-${maxCupos}`}
                            aria-label={`Cupos de ${curso.nombreAsignatura} grupo ${curso.grupo ?? ''}`}
                          />
                          {erroresCupos[curso.id] && (
                            <span className="pc-cupos-error" role="alert">{erroresCupos[curso.id]}</span>
                          )}
                        </div>
                      ) : (
                        <span>{curso.cupos != null ? curso.cupos : <span className="pc-text-muted">—</span>}</span>
                      )}
                    </td>
                    <td>
                      {excluido ? (
                        <span className="pc-badge pc-badge-excluido">Excluido</span>
                      ) : curso.requiereRevision ? (
                        <span className="pc-badge pc-badge-revision" title={curso.motivoRevision}>Requiere revisión</span>
                      ) : (
                        <span className={`pc-badge ${curso.estado === 'ASIGNADO' ? 'pc-badge-success' : 'pc-badge-warning'}`}>
                          {curso.estado}
                        </span>
                      )}
                    </td>
                    {(puedeAjustarProgramacion || puedeEditarCupos) && (
                      <td>
                        <div className="pc-acciones-grupo">
                          {puedeEditarCupos && !excluido && (
                            <button
                              type="button"
                              className={`pc-btn pc-btn-sm ${filaEditando === curso.id ? 'pc-btn-primary' : 'pc-btn-secondary'}`}
                              onClick={() => toggleFilaCupos(curso)}
                              disabled={guardandoCupos || (filaEditando != null && filaEditando !== curso.id)}
                              title={filaEditando === curso.id ? 'Guardar cupos de este grupo' : 'Editar cupos'}
                            >
                              {guardandoCupos && filaEditando === curso.id
                                ? <RefreshCw size={14} className="pc-spin" />
                                : filaEditando === curso.id
                                  ? <Check size={14} />
                                  : <Pencil size={14} />}
                              <span>{guardandoCupos && filaEditando === curso.id ? 'Guardando…' : filaEditando === curso.id ? 'Listo' : 'Editar'}</span>
                            </button>
                          )}
                          {puedeAjustarProgramacion && !excluido && curso.requiereRevision && (
                            <button
                              type="button"
                              className="pc-btn pc-btn-primary pc-btn-sm"
                              onClick={() => handleConfirmarRevision(curso)}
                              disabled={confirmandoRevId === curso.id}
                              title={`Confirmar revisión y quitar aviso (${curso.motivoRevision || 'Requiere revisión'})`}
                            >
                              {confirmandoRevId === curso.id ? <RefreshCw size={14} className="pc-spin" /> : <Check size={14} />}
                              <span>{confirmandoRevId === curso.id ? 'Confirmando…' : 'Confirmar'}</span>
                            </button>
                          )}
                          {puedeAjustarProgramacion && (
                            excluido ? (
                              <button
                                type="button"
                                className="pc-btn pc-btn-secondary pc-btn-sm"
                                onClick={() => abrirReactivacion(curso)}
                              >
                                <RotateCcw size={14} />
                                <span>Reactivar</span>
                              </button>
                            ) : (
                              <button
                                type="button"
                                className="pc-btn pc-btn-danger-outline pc-btn-sm"
                                onClick={() => abrirExclusion(curso)}
                              >
                                <Ban size={14} />
                                <span>Excluir</span>
                              </button>
                            )
                          )}
                          {puedeAjustarProgramacion && !curso.idDocente && (
                            <button
                              type="button"
                              className="pc-btn pc-btn-danger-outline pc-btn-sm"
                              onClick={() => handleEliminarCurso(curso)}
                              disabled={eliminandoId === curso.id}
                              title="Eliminar definitivamente este curso sin docente de la base de datos"
                              style={{ padding: '0.35rem 0.5rem' }}
                            >
                              {eliminandoId === curso.id ? <RefreshCw size={14} className="pc-spin" /> : <Trash2 size={14} />}
                            </button>
                          )}
                        </div>
                      </td>
                    )}
                  </tr>
                )
              })
            )}
          </tbody>
        </table>
      </div>

      {/* Barra inferior: paginación + botón Guardar cupos */}
      <div
        className="pc-cupos-actions-bar"
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          flexWrap: 'wrap',
          gap: '0.75rem',
          marginTop: '0.75rem'
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap' }}>
          <span className="pc-text-muted" style={{ fontSize: '0.84rem' }}>
            {filtrados.length === 0
              ? '0 cursos'
              : `Mostrando ${inicioPagina + 1}–${Math.min(inicioPagina + pageSize, filtrados.length)} de ${filtrados.length} (página ${paginaSegura} de ${totalPaginas})`}
          </span>
          {totalPaginas > 1 && (
            <>
              <button
                type="button"
                className="pc-btn pc-btn-secondary pc-btn-sm"
                onClick={() => setPaginaActual((p) => Math.max(1, p - 1))}
                disabled={paginaSegura <= 1}
              >
                Anterior
              </button>
              <button
                type="button"
                className="pc-btn pc-btn-secondary pc-btn-sm"
                onClick={() => setPaginaActual((p) => Math.min(totalPaginas, p + 1))}
                disabled={paginaSegura >= totalPaginas}
              >
                Siguiente
              </button>
            </>
          )}
        </div>

        {puedeEditarCupos && (
          <button
            type="button"
            className="pc-btn pc-btn-primary pc-btn-sm"
            onClick={guardarTodosCupos}
            disabled={guardandoCupos || cuposModificados.length === 0}
          >
            {guardandoCupos ? <RefreshCw size={14} className="pc-spin" /> : <Check size={14} />}
            <span>Guardar cupos{cuposModificados.length > 0 ? ` (${cuposModificados.length})` : ''}</span>
          </button>
        )}
      </div>

      {ajuste && (
        <div className="pc-modal-backdrop">
          <div className="pc-modal" role="dialog" aria-modal="true">
            <div className="pc-modal-header">
              <div className="pc-modal-title-with-icon">
                {ajuste.tipo === 'excluir' ? (
                  <Ban size={22} className="pc-text-warning" />
                ) : (
                  <RotateCcw size={22} />
                )}
                <h3>
                  {ajuste.tipo === 'excluir'
                    ? `Excluir grupo ${ajuste.curso.grupo} de ${ajuste.curso.nombreAsignatura}`
                    : `Reactivar curso de ${ajuste.curso.nombreAsignatura}`}
                </h3>
              </div>
              <button type="button" className="pc-btn-close" onClick={cerrarAjuste} disabled={guardando}>
                ✕
              </button>
            </div>

            <div className="pc-modal-body">
              <p>
                <strong>{ajuste.curso.nombreAsignatura}</strong> · {ajuste.curso.nombrePrograma} · {ajuste.curso.jornada}
              </p>

              {ajuste.tipo === 'excluir' && (
                <>
                  <h4 className="pc-ajuste-subtitulo">Así quedarán los grupos de {ajuste.curso.nombreAsignatura}</h4>
                  {cargandoAjuste ? (
                    <p className="pc-text-muted">
                      <RefreshCw size={14} className="pc-spin" /> Calculando vista previa…
                    </p>
                  ) : ajuste.vistaPrevia ? (
                    <table className="pc-table pc-table-compacta">
                      <thead>
                        <tr>
                          <th>Programa</th>
                          <th>Jornada</th>
                          <th>Antes</th>
                          <th />
                          <th>Después</th>
                        </tr>
                      </thead>
                      <tbody>
                        {ajuste.vistaPrevia.cursos.map((g) => {
                          const cambia = g.grupoAntes !== g.grupoDespues
                          return (
                            <tr
                              key={g.id}
                              className={g.id === ajuste.curso.id ? 'pc-row-excluido' : cambia ? 'pc-row-cambio' : ''}
                            >
                              <td>{g.nombrePrograma}</td>
                              <td>{g.jornada}</td>
                              <td>{g.grupoAntes != null ? `Grupo ${g.grupoAntes}` : '—'}</td>
                              <td><ArrowRight size={14} /></td>
                              <td>
                                {g.excluido ? (
                                  <span className="pc-badge pc-badge-excluido">Excluido</span>
                                ) : (
                                  <strong>Grupo {g.grupoDespues}</strong>
                                )}
                              </td>
                            </tr>
                          )
                        })}
                      </tbody>
                    </table>
                  ) : null}
                </>
              )}

              {ajuste.tipo === 'reactivar' && (
                <div className="pc-alert pc-alert-info-ajuste">
                  <span>
                    El curso volverá a la programación sin docente y tomará el siguiente grupo de la serie
                    (<strong>Grupo {ajuste.grupoEstimado}</strong>). Los demás cursos no cambian.
                  </span>
                </div>
              )}

              <div className="pc-field-group">
                <label htmlFor="pc-justificacion">Justificación (obligatoria)</label>
                <textarea
                  id="pc-justificacion"
                  className="pc-textarea"
                  rows={3}
                  maxLength={MAX_JUSTIFICACION}
                  value={justificacion}
                  onChange={(e) => {
                    setJustificacion(e.target.value)
                    if (errorAjuste) setErrorAjuste(null)
                  }}
                  placeholder={
                    ajuste.tipo === 'excluir'
                      ? 'Ej. El programa no tiene estudiantes que vean esta asignatura en el periodo'
                      : 'Ej. Se confirmaron estudiantes del programa para esta asignatura'
                  }
                  disabled={guardando}
                />
                <small className="pc-text-muted">{justificacion.length}/{MAX_JUSTIFICACION}</small>
              </div>

              {errorAjuste && (
                <div className="pc-alert pc-alert-warning" role="alert">
                  <AlertTriangle size={18} />
                  <span>{errorAjuste}</span>
                </div>
              )}
            </div>

            <div className="pc-modal-footer">
              <button type="button" className="pc-btn pc-btn-secondary" onClick={cerrarAjuste} disabled={guardando}>
                Cancelar
              </button>
              <button
                type="button"
                className={`pc-btn ${ajuste.tipo === 'excluir' ? 'pc-btn-warning' : 'pc-btn-primary'}`}
                onClick={confirmar}
                disabled={guardando || cargandoAjuste || (ajuste.tipo === 'excluir' && !ajuste.vistaPrevia)}
              >
                {guardando ? <RefreshCw size={16} className="pc-spin" /> : null}
                <span>{ajuste.tipo === 'excluir' ? 'Confirmar exclusión' : 'Confirmar reactivación'}</span>
              </button>
            </div>
          </div>

          {/* Alerta emergente: el curso tiene docente asignado */}
          {confirmarDocente && (
            <div className="pc-modal-backdrop pc-modal-backdrop-top">
              <div className="pc-modal pc-modal-sm" role="alertdialog" aria-modal="true">
                <div className="pc-modal-header">
                  <div className="pc-modal-title-with-icon">
                    <UserX size={22} className="pc-text-warning" />
                    <h3>El curso tiene docente asignado</h3>
                  </div>
                </div>
                <div className="pc-modal-body">
                  <p>
                    <strong>{ajuste.curso.nombreDocente || 'Un docente'}</strong> está asignado al grupo{' '}
                    {ajuste.curso.grupo} de {ajuste.curso.nombreAsignatura}. Al excluir el curso se quitará esta
                    asignación.
                  </p>
                  <p className="pc-text-muted">¿Desea continuar?</p>
                </div>
                <div className="pc-modal-footer">
                  <button
                    type="button"
                    className="pc-btn pc-btn-secondary"
                    onClick={cerrarAjuste}
                    disabled={guardando}
                  >
                    Cancelar
                  </button>
                  <button
                    type="button"
                    className="pc-btn pc-btn-warning"
                    onClick={() => aplicar(justificacion.trim())}
                    disabled={guardando}
                  >
                    {guardando ? <RefreshCw size={16} className="pc-spin" /> : null}
                    <span>Quitar docente y excluir</span>
                  </button>
                </div>
              </div>
            </div>
          )}
        </div>
      )}

      {/* Modal de Confirmación para Exportar Programación a Excel */}
      {mostrarModalExportar && (
        <div className="pc-modal-backdrop">
          <div className="pc-modal" role="dialog" aria-modal="true" style={{ maxWidth: '520px' }}>
            <div className="pc-modal-header">
              <div className="pc-modal-title-with-icon">
                <FileSpreadsheet size={22} style={{ color: '#16a34a' }} />
                <h3>Confirmar Exportación a Excel</h3>
              </div>
            </div>
            <div className="pc-modal-body">
              <p style={{ marginBottom: '1rem', lineHeight: '1.5', color: '#334155' }}>
                Está a punto de exportar la programación académica oficial del período{' '}
                <strong>{periodoNombre || `ID ${periodoId}`}</strong> a un libro de Microsoft Excel (.xlsx).
              </p>

              <div className="pc-export-summary-box">
                <div className="pc-export-summary-row">
                  <span className="pc-export-summary-label">Alcance del Programa:</span>
                  <span className="pc-export-summary-val">
                    {filtroPrograma
                      ? (programas.find((p) => p.code_program === filtroPrograma)?.name_program || filtroPrograma)
                      : 'Todos los programas académicos'}
                  </span>
                </div>
                <div className="pc-export-summary-row">
                  <span className="pc-export-summary-label">Total Cursos Activos:</span>
                  <span className="pc-export-summary-val">
                    {filtrados.filter((c) => c.estado !== 'EXCLUIDO').length} cursos
                  </span>
                </div>
                <div className="pc-export-summary-row">
                  <span className="pc-export-summary-label">Cursos con Docente Asignado:</span>
                  <span className="pc-export-summary-val">
                    {filtrados.filter((c) => c.estado !== 'EXCLUIDO' && c.idDocente).length} de{' '}
                    {filtrados.filter((c) => c.estado !== 'EXCLUIDO').length}
                  </span>
                </div>
              </div>

              <div style={{
                background: '#eff6ff',
                border: '1px solid #bfdbfe',
                borderRadius: '8px',
                padding: '0.75rem 1rem',
                marginBottom: '1rem',
                display: 'flex',
                gap: '0.5rem',
                alignItems: 'flex-start'
              }}>
                <AlertTriangle size={18} style={{ color: '#2563eb', flexShrink: 0, marginTop: '2px' }} />
                <p style={{ margin: 0, fontSize: '0.85rem', color: '#1e40af' }}>
                  El archivo generado incluirá: Plan (Código), Jornada, Semestre, Código y Nombre de Asignatura, Grupo,
                  Intensidad Horaria, Cédula, Nombre, Categoría y Vinculación del Docente, y Horario completo en 1 o 2 días.
                </p>
              </div>
            </div>
            <div className="pc-modal-footer">
              <button
                type="button"
                className="pc-btn pc-btn-secondary"
                onClick={() => setMostrarModalExportar(false)}
                disabled={exportando}
              >
                Cancelar
              </button>
              <button
                type="button"
                className="pc-btn pc-btn-success"
                disabled={exportando}
                onClick={handleExportarExcel}
              >
                {exportando ? (
                  <>
                    <RefreshCw size={16} className="pc-spin" />
                    <span>Generando Excel...</span>
                  </>
                ) : (
                  <>
                    <Download size={16} />
                    <span>Descargar Excel</span>
                  </>
                )}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal: agregar curso manual o grupo adicional sin modificar la malla */}
      {modalManual && (() => {
        const progSel = programas.find((p) => p.code_program === modalManual.codeProgram)
        const maxSem = Number(progSel?.numero_semestre) || 10
        const q = busquedaAsigManual.trim().toLowerCase()
        const filtradasAsig = q
          ? catalogoAsig.filter((a) => `${a.code_course} ${a.name_course}`.toLowerCase().includes(q))
          : catalogoAsig
        const visiblesAsig = filtradasAsig.slice(0, 50)
        const asigSel = catalogoAsig.find((a) => a.code_course === modalManual.codeCourse)

        return (
          <div
            className="pc-modal-backdrop"
            onClick={() => !guardandoManual && setModalManual(null)}
            role="dialog"
            aria-modal="true"
            aria-labelledby="pc-modal-manual-titulo"
          >
            <div
              className="pc-modal"
              style={{ maxWidth: '580px', width: '95%', maxHeight: '90dvh', display: 'flex', flexDirection: 'column', overflow: 'hidden' }}
              onClick={(e) => e.stopPropagation()}
            >
              <form onSubmit={handleGuardarCursoManual} style={{ display: 'flex', flexDirection: 'column', minHeight: 0, flex: 1 }}>
                <div className="pc-modal-header" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <div>
                    <h3 id="pc-modal-manual-titulo" style={{ margin: 0 }}>Agregar curso manual a la programación</h3>
                    <p style={{ margin: '0.25rem 0 0', fontSize: '0.82rem', color: '#64748b' }}>
                      Crea un curso o grupo adicional (50, 51, …) sin modificar la malla. Luego podrás asignarle docente en <strong>Asignación Docente</strong>.
                    </p>
                  </div>
                  <button
                    type="button"
                    className="pc-btn pc-btn-secondary"
                    style={{ padding: '0.35rem', minWidth: 'auto' }}
                    onClick={() => setModalManual(null)}
                    disabled={guardandoManual}
                    aria-label="Cerrar"
                  >
                    <X size={16} />
                  </button>
                </div>

                <div className="pc-modal-body" style={{ overflowY: 'auto', flex: 1, minHeight: 0, display: 'flex', flexDirection: 'column', gap: '0.85rem' }}>
                  {errorManual && (
                    <div className="pc-alert pc-alert-warning" role="alert" style={{ margin: 0 }}>
                      <AlertTriangle size={16} />
                      <span>{errorManual}</span>
                    </div>
                  )}

                  <div>
                    <label style={{ display: 'block', fontSize: '0.82rem', fontWeight: 600, marginBottom: '0.3rem' }}>
                      Programa académico *
                    </label>
                    <select
                      className="pc-select"
                      style={{ width: '100%' }}
                      value={modalManual.codeProgram}
                      onChange={(e) => {
                        const cod = e.target.value
                        const info = programas.find((p) => p.code_program === cod)
                        const jor = info?.jornada === 'NOCTURNA' || cod.endsWith('-NOC') ? 'NOCTURNA' : 'DIURNA'
                        const nuevoMax = Number(info?.numero_semestre) || 10
                        setModalManual((prev) => ({
                          ...prev,
                          codeProgram: cod,
                          jornada: jor,
                          semestre: Math.min(prev.semestre, nuevoMax)
                        }))
                      }}
                      required
                    >
                      <option value="">Seleccione un programa...</option>
                      {programas.map((p) => (
                        <option key={p.code_program} value={p.code_program}>
                          {p.code_program} — {p.name_program}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: '0.65rem' }}>
                    <div>
                      <label style={{ display: 'block', fontSize: '0.82rem', fontWeight: 600, marginBottom: '0.3rem' }}>
                        Semestre *
                      </label>
                      <select
                        className="pc-select"
                        style={{ width: '100%' }}
                        value={modalManual.semestre}
                        onChange={(e) => setModalManual({ ...modalManual, semestre: Number(e.target.value) })}
                        required
                      >
                        {Array.from({ length: maxSem }, (_, idx) => idx + 1).map((s) => (
                          <option key={s} value={s}>Semestre {s}</option>
                        ))}
                      </select>
                    </div>

                    <div>
                      <label style={{ display: 'block', fontSize: '0.82rem', fontWeight: 600, marginBottom: '0.3rem' }}>
                        Jornada *
                      </label>
                      <select
                        className="pc-select"
                        style={{ width: '100%' }}
                        value={modalManual.jornada}
                        onChange={(e) => setModalManual({ ...modalManual, jornada: e.target.value })}
                        required
                      >
                        <option value="DIURNA">Diurna</option>
                        <option value="NOCTURNA">Nocturna</option>
                      </select>
                    </div>

                    <div>
                      <label style={{ display: 'block', fontSize: '0.82rem', fontWeight: 600, marginBottom: '0.3rem' }}>
                        Cupos (opcional)
                      </label>
                      <input
                        type="number"
                        min={1}
                        max={maxCupos}
                        className="pc-input"
                        style={{ width: '100%' }}
                        placeholder={`1 - ${maxCupos}`}
                        value={modalManual.cupos}
                        onChange={(e) => setModalManual({ ...modalManual, cupos: e.target.value })}
                      />
                    </div>
                  </div>

                  <div>
                    <label style={{ display: 'block', fontSize: '0.82rem', fontWeight: 600, marginBottom: '0.3rem' }}>
                      Asignatura del catálogo *
                    </label>
                    <input
                      type="text"
                      className="pc-input"
                      style={{ width: '100%', marginBottom: '0.4rem' }}
                      placeholder="Buscar por código o nombre (ej. 402222M, Costos II, 801014M)..."
                      value={busquedaAsigManual}
                      onChange={(e) => setBusquedaAsigManual(e.target.value)}
                    />
                    {asigSel && (
                      <div style={{
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        gap: '0.5rem',
                        padding: '0.45rem 0.65rem',
                        background: '#eff6ff',
                        border: '1px solid #93c5fd',
                        borderRadius: '8px',
                        fontSize: '0.82rem',
                        color: '#1e3a8a',
                        marginBottom: '0.4rem'
                      }}>
                        <span>
                          <strong>Seleccionada:</strong> {asigSel.code_course} — {asigSel.name_course}
                          {asigSel.horas_semanales != null ? ` (${asigSel.horas_semanales} h/sem)` : ''}
                        </span>
                        <button
                          type="button"
                          onClick={() => setModalManual({ ...modalManual, codeCourse: '' })}
                          style={{ background: 'none', border: 'none', cursor: 'pointer', color: '#1e3a8a', padding: '0 0.2rem' }}
                          title="Quitar selección"
                        >
                          <X size={14} />
                        </button>
                      </div>
                    )}
                    <div style={{
                      maxHeight: '170px',
                      overflowY: 'auto',
                      border: '1px solid #cbd5e1',
                      borderRadius: '8px',
                      background: '#ffffff'
                    }}>
                      {cargandoCatalogo ? (
                        <div style={{ padding: '0.75rem', fontSize: '0.82rem', color: '#64748b', textAlign: 'center' }}>
                          Cargando catálogo de asignaturas...
                        </div>
                      ) : visiblesAsig.length === 0 ? (
                        <div style={{ padding: '0.75rem', fontSize: '0.82rem', color: '#64748b', textAlign: 'center' }}>
                          No se encontraron asignaturas para "{busquedaAsigManual}".
                        </div>
                      ) : (
                        <>
                          {visiblesAsig.map((a) => {
                            const elegida = a.code_course === modalManual.codeCourse
                            return (
                              <button
                                key={a.code_course}
                                type="button"
                                onClick={() => setModalManual({ ...modalManual, codeCourse: a.code_course })}
                                style={{
                                  width: '100%',
                                  display: 'flex',
                                  justifyContent: 'space-between',
                                  alignItems: 'center',
                                  gap: '0.5rem',
                                  padding: '0.48rem 0.7rem',
                                  border: 'none',
                                  borderBottom: '1px solid #f1f5f9',
                                  background: elegida ? '#dbeafe' : 'transparent',
                                  color: '#0f172a',
                                  fontSize: '0.81rem',
                                  textAlign: 'left',
                                  cursor: 'pointer'
                                }}
                              >
                                <span><strong>{a.code_course}</strong> — {a.name_course}</span>
                                <span style={{ fontSize: '0.73rem', color: '#64748b', flexShrink: 0 }}>
                                  {a.horas_semanales != null ? `${a.horas_semanales}h` : 'Sin h'} · {a.credits ?? 0} cr
                                </span>
                              </button>
                            )
                          })}
                          {filtradasAsig.length > 50 && (
                            <div style={{ padding: '0.4rem 0.7rem', fontSize: '0.74rem', color: '#64748b', background: '#f8fafc' }}>
                              Mostrando 50 de {filtradasAsig.length}. Escribe más letras del código o nombre para filtrar.
                            </div>
                          )}
                        </>
                      )}
                    </div>
                  </div>

                  <div>
                    <label style={{ display: 'block', fontSize: '0.82rem', fontWeight: 600, marginBottom: '0.3rem' }}>
                      Observación / motivo (opcional, se registra en bitácora)
                    </label>
                    <input
                      type="text"
                      maxLength={MAX_JUSTIFICACION}
                      className="pc-input"
                      style={{ width: '100%' }}
                      placeholder="Ej. Grupo adicional de práctica o sustitución puntual en el período..."
                      value={modalManual.justificacion}
                      onChange={(e) => setModalManual({ ...modalManual, justificacion: e.target.value })}
                    />
                  </div>
                </div>

                <div className="pc-modal-footer">
                  <button
                    type="button"
                    className="pc-btn pc-btn-secondary"
                    onClick={() => setModalManual(null)}
                    disabled={guardandoManual}
                  >
                    Cancelar
                  </button>
                  <button
                    type="submit"
                    className="pc-btn pc-btn-primary"
                    disabled={guardandoManual || !modalManual.codeProgram || !modalManual.codeCourse}
                  >
                    {guardandoManual ? <RefreshCw size={15} className="pc-spin" /> : <Plus size={15} />}
                    <span>{guardandoManual ? 'Agregando...' : 'Agregar a programación'}</span>
                  </button>
                </div>
              </form>
            </div>
          </div>
        )
      })()}

    </div>
  )
}
