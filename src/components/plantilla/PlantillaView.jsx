import React, { useState, useEffect, useMemo, useCallback } from 'react'
import {
  Users,
  UserX,
  Search,
  GraduationCap,
  Award,
  Mail,
  Phone,
  MapPin,
  BookOpen,
  Plus,
  Edit2,
  Eye,
  RefreshCw,
  AlertTriangle,
  AlertCircle,
  Star,
  CheckCircle2,
  XCircle,
  ChevronDown,
  CalendarPlus,
  Upload,
  FileSpreadsheet,
  Info,
  Download,
  RotateCcw,
  X
} from 'lucide-react'
import {
  getEvaluacionesPorDocente,
  guardarEvaluacionDocente,
  importarDocentesCsv,
  deshacerImportacionDocentesCsv
} from '../../services/docenteService'
import '../asociaciones/AsociacionesDocentesView.css'
import { listarEscuelas } from '../../services/asociacionesService'
import { getPeriodos, ESTADOS_PERIODO } from '../../services/periodosService'
import {
  getCoordinadores,
  createCoordinador,
  updateCoordinador,
  deleteCoordinador,
  toggleCoordinadorActivo,
  getDocentes,
  createDocente,
  updateDocente,
  toggleDocenteEstado,
  getFacultades
} from '../../services/academicService'

import AccesoExtraordinario from '../accesoExtraordinario/AccesoExtraordinario'
import { getCargaPorPeriodo } from '../../services/docenteService'
import { consultarDisponibilidadesPorPeriodo } from '../../services/DisponibilidadService'
import CargaDocente, { CargaBarra } from '../cargaDocente/CargaDocente'

/**
 * PlantillaView - Módulo de visualización y gestión unificada de
 * Perfiles de Docentes y Coordinadores de Programa.
 * 
 * Permite filtrar por rol, programa académico, estado y categoría,
 * visualizar la ficha detallada, alternar el estado (Activo/Inactivo)
 * y registrar nuevos docentes o coordinadores.
 */
const TIPO_DOCENTE_LABEL = {
  NOMBRADO: 'Nombrado',
  OCASIONAL: 'Ocasional',
  CATEDRA: 'Hora cátedra',
  HORA_CATEDRA: 'Hora cátedra',
}

const CATEGORIA_LABEL = {
  AUXILIAR: 'Auxiliar',
  ASISTENTE: 'Asistente',
  ASOCIADO: 'Asociado',
  TITULAR: 'Titular',
}

const formatTipoDocente = (raw) => {
  if (!raw) return 'No asignado'
  const key = String(raw).trim().toUpperCase().replace(/\s+/g, '_')
  return TIPO_DOCENTE_LABEL[key] || raw
}

const formatCategoria = (raw) => {
  if (!raw) return 'No asignada'
  const key = String(raw).trim().toUpperCase().replace(/^PROFESOR\s+/, '')
  return CATEGORIA_LABEL[key] || raw
}

export default function PlantillaView({ programas = [], onShowToast, onRegistrarDisponibilidad }) {
  // --- Estados de datos ---
  const [coordinadores, setCoordinadores] = useState([])
  const [docentes, setDocentes] = useState([])
  const [categoriasList, setCategoriasList] = useState([])
  const [tiposContratoList, setTiposContratoList] = useState([])
  const [facultadesList, setFacultadesList] = useState([])
  const [escuelasList, setEscuelasList] = useState([])
  const [escuelaSearch, setEscuelaSearch] = useState('')
  const [loading, setLoading] = useState(true)

  // --- Carga horaria por período ---
  const [periodos, setPeriodos] = useState([])
  const [periodoId, setPeriodoId] = useState('')
  const [cargaPorDocente, setCargaPorDocente] = useState({}) // docente_id -> resumen
  const [limiteCarga, setLimiteCarga] = useState(20)
  const [disponibilidadesPorDocente, setDisponibilidadesPorDocente] = useState({})
  const [dispCargada, setDispCargada] = useState(false)

  // --- Filtros y Navegación ---
  const [activeSubTab, setActiveSubTab] = useState('docentes') // 'docentes' | 'coordinadores'
  const [searchTerm, setSearchTerm] = useState('')
  const [filterPrograma, setFilterPrograma] = useState('')
  const [filterEscuela, setFilterEscuela] = useState('')
  const [filterEstado, setFilterEstado] = useState('todos') // 'todos' | 'activo' | 'inactivo'
  const [filterCategoria, setFilterCategoria] = useState('')

  // --- Modales ---
  const [selectedProfile, setSelectedProfile] = useState(null)
  const [isCoordModalOpen, setIsCoordModalOpen] = useState(false)
  const [busquedaDocenteCoord, setBusquedaDocenteCoord] = useState('')
  const [editingCoord, setEditingCoord] = useState(null)
  const [deletingCoord, setDeletingCoord] = useState(null)
  const [isDocenteModalOpen, setIsDocenteModalOpen] = useState(false)
  const [editingDocente, setEditingDocente] = useState(null)
  const [submitting, setSubmitting] = useState(false)
  const [importandoCsv, setImportandoCsv] = useState(false)
  const [revirtiendoCsv, setRevirtiendoCsv] = useState(false)
  const [isCsvModalOpen, setIsCsvModalOpen] = useState(false)
  const [archivoCsv, setArchivoCsv] = useState(null)
  const [errorCsv, setErrorCsv] = useState('')
  const [resultadoCsv, setResultadoCsv] = useState(null)
  const csvInputRef = React.useRef(null)
  const abortCsvRef = React.useRef(null)

  const abrirModalCsv = () => {
    setArchivoCsv(null)
    setErrorCsv('')
    setResultadoCsv(null)
    setIsCsvModalOpen(true)
  }

  const cerrarModalCsv = () => {
    if (importandoCsv || revirtiendoCsv) return
    setIsCsvModalOpen(false)
    setArchivoCsv(null)
    setErrorCsv('')
    setResultadoCsv(null)
  }

  const handleCancelarSubidaCsv = () => {
    abortCsvRef.current?.abort()
  }

  const handleDeshacerImportacionCsv = async () => {
    const importacionId = resultadoCsv?.importacion_id
    if (!importacionId || revirtiendoCsv) return
    if (!window.confirm('¿Deseas deshacer esta carga? Se eliminarán los docentes creados y se restaurarán los datos previos de los docentes actualizados.')) {
      return
    }
    setRevirtiendoCsv(true)
    setErrorCsv('')
    try {
      const resp = await deshacerImportacionDocentesCsv(importacionId)
      const eliminados = Number(resp?.eliminados ?? 0)
      const restaurados = Number(resp?.restaurados ?? 0)
      setResultadoCsv(null)
      setArchivoCsv(null)
      onShowToast?.(
        `Carga revertida: ${eliminados} docente(s) eliminado(s) y ${restaurados} restaurado(s).`,
        'info'
      )
      await loadAllData()
    } catch (err) {
      const msg = err?.message || 'No se pudo deshacer la carga de la plantilla CSV'
      setErrorCsv(msg)
      onShowToast?.(msg, 'error')
    } finally {
      setRevirtiendoCsv(false)
    }
  }

  const descargarPlantillaCsv = () => {
    const contenido = [
      'nombres,apellidos,tipo_documento,numero_documento,correo_institucional,tipo_docente,categoria,telefono,celular,direccion',
      'María Fernanda,Gómez Pérez,CC,1112345678,maria.gomez@correounivalle.edu.co,Nombrado,Asociado,6022750000,3101234567,Calle 10 # 5-20 Palmira',
      'Carlos Andrés,Ríos López,CC,1119876543,carlos.rios@correounivalle.edu.co,Cátedra,Auxiliar,,3159876543,'
    ].join('\n')
    const blob = new Blob(['\uFEFF' + contenido], { type: 'text/csv;charset=utf-8;' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = 'plantilla_docentes_ejemplo.csv'
    document.body.appendChild(a)
    a.click()
    a.remove()
    URL.revokeObjectURL(url)
  }

  const handleSubirPlantillaCsv = async () => {
    if (!archivoCsv || importandoCsv) {
      if (!archivoCsv) setErrorCsv('Seleccione un archivo CSV antes de importar.')
      return
    }
    const controller = new AbortController()
    abortCsvRef.current = controller
    setImportandoCsv(true)
    setErrorCsv('')
    try {
      const res = await importarDocentesCsv(archivoCsv, controller.signal)
      setResultadoCsv(res)
      const msg = `Plantilla importada: ${res.creados} creados, ${res.actualizados} actualizados${res.omitidos ? `, ${res.omitidos} omitidos` : ''}. Usuarios sincronizados.`
      onShowToast?.(msg, res.omitidos > 0 ? 'warning' : 'success')
      await loadAllData()
    } catch (err) {
      if (err?.name === 'AbortError') {
        setErrorCsv('Proceso cancelado por el usuario.')
        onShowToast?.('Carga de plantilla CSV cancelada', 'info')
        return
      }
      const msg = err.message || 'No se pudo importar la plantilla CSV'
      setErrorCsv(msg)
      onShowToast?.(msg, 'error')
    } finally {
      abortCsvRef.current = null
      setImportandoCsv(false)
    }
  }
  const [openActionsId, setOpenActionsId] = useState(null)
  const [evaluationProfile, setEvaluationProfile] = useState(null)
  const [evaluationPeriod, setEvaluationPeriod] = useState(null)
  const [evaluationCourses, setEvaluationCourses] = useState([])
  const [evaluationLoading, setEvaluationLoading] = useState(false)
  const [evaluationSaving, setEvaluationSaving] = useState(false)

  // Formulario de Coordinador
  const [coordFormData, setCoordFormData] = useState({
    identificacion: '',
    nombre_completo: '',
    categoria: 'Auxiliar',
    tipo_contrato: 'Nombrado',
    correo_institucional: '',
    correo: '',
    telefono: '',
    code_program: '',
    activo: true,
  })

  // Formulario de Docente
  const [docenteFormData, setDocenteFormData] = useState({
    nombres: '',
    apellidos: '',
    tipo_documento: 'CC',
    numero_documento: '',
    correo_institucional: '',
    telefono: '',
    celular: '',
    direccion: '',
    tipo_docente: '',
    categoria: '',
    codigos_escuelas: [],
  })

  // --- Carga inicial y recarga ---
  const loadAllData = useCallback(async () => {
    setLoading(true)
    try {
      const [coordsRes, docsRes, facsRes, escRes] = await Promise.allSettled([
        getCoordinadores(),
        getDocentes(),
        getFacultades(),
        listarEscuelas(),
      ])

      if (escRes.status === 'fulfilled' && Array.isArray(escRes.value)) {
        setEscuelasList(escRes.value)
      }

      if (coordsRes.status === 'fulfilled' && Array.isArray(coordsRes.value)) {
        setCoordinadores(coordsRes.value)
      }
      if (docsRes.status === 'fulfilled' && Array.isArray(docsRes.value)) {
        setDocentes(docsRes.value)
      }
      if (facsRes.status === 'fulfilled' && Array.isArray(facsRes.value)) {
        setFacultadesList(facsRes.value.filter(f => f.id !== 2 && f.id !== 3))
      }
    } catch (err) {
      console.error('Error al cargar plantilla académica:', err)
      if (onShowToast) onShowToast('Error al cargar datos de la plantilla', 'error')
    } finally {
      setLoading(false)
    }
  }, [onShowToast])

  useEffect(() => {
    loadAllData()
  }, [loadAllData])

  // Períodos: el vigente queda seleccionado por defecto
  useEffect(() => {
    let cancelado = false
    getPeriodos()
      .then(lista => {
        if (cancelado) return
        setPeriodos(lista)
        const inicial = lista.find(p => p.vigente) || lista[0]
        if (inicial) setPeriodoId(String(inicial.id))
      })
      .catch(err => console.warn('No se pudieron cargar los períodos:', err))
    return () => { cancelado = true }
  }, [])

  // Horas de todos los docentes en el período elegido (una sola llamada)
  useEffect(() => {
    if (!periodoId) {
      setCargaPorDocente({})
      setDisponibilidadesPorDocente({})
      setDispCargada(false)
      return undefined
    }
    let cancelado = false
    setDispCargada(false)
    getCargaPorPeriodo(periodoId)
      .then(filas => {
        if (cancelado) return
        const mapa = {}
        filas.forEach(f => { mapa[f.docente_id] = f })
        setCargaPorDocente(mapa)
        if (filas[0]) setLimiteCarga(filas[0].limite)
      })
      .catch(err => {
        if (!cancelado && onShowToast) onShowToast('No se pudo cargar la carga horaria: ' + err.message, 'error')
      })

    consultarDisponibilidadesPorPeriodo(periodoId)
      .then(mapaDisp => {
        if (cancelado) return
        setDisponibilidadesPorDocente(mapaDisp && typeof mapaDisp === 'object' ? mapaDisp : {})
        setDispCargada(true)
      })
      .catch(() => {
        if (!cancelado) {
          setDisponibilidadesPorDocente({})
          setDispCargada(false)
        }
      })

    return () => { cancelado = true }
  }, [periodoId, onShowToast])

  // --- Normalizar y Unificar Lista de Perfiles ---
  const unifiedList = useMemo(() => {
    const coordsUnified = coordinadores.map(c => ({
      id: `coord-${c.id}`,
      rawId: c.id,
      tipoRol: 'COORDINADOR',
      nombre: c.nombre_completo,
      identificacion: c.identificacion,
      tipoDocumento: 'CC',
      numeroDocumento: c.identificacion,
      codigo: null,
      correoInstitucional: c.correo_institucional,
      correoPersonal: c.correo,
      telefono: c.telefono,
      codeProgram: c.code_program,
      nameProgram: c.name_program,
      categoria: c.categoria || 'No asignada',
      tipoContrato: c.tipo_contrato || 'No asignado',
      activo: c.activo !== false,
      createdAt: c.created_at,
      rawObject: c,
    }))

    const docsUnified = docentes.map(d => ({
      id: `doc-${d.id}`,
      rawId: d.id,
      tipoRol: 'DOCENTE',
      nombre: `${d.nombres || ''} ${d.apellidos || ''}`.trim() || d.codigo,
      identificacion: d.numero_documento,
      tipoDocumento: d.tipo_documento || 'CC',
      numeroDocumento: d.numero_documento,
      codigo: d.codigo,
      correoInstitucional: d.correo_institucional,
      correoPersonal: null,
      telefono: d.telefono,
      celular: d.celular,
      direccion: d.direccion,
      codeProgram: d.code_program,
      escuelas: Array.isArray(d.escuelas) ? d.escuelas : [],
      escuelasTexto: Array.isArray(d.escuelas) && d.escuelas.length > 0
        ? d.escuelas.map((e) => `${e.codigo} - ${e.nombre}`).join(', ')
        : '',
      idFacultad: d.id_facultad,
      nombreFacultad:
        d.nombre_facultad ||
        facultadesList.find(f => String(f.id) === String(d.id_facultad))?.nombre ||
        d.nombre_programa ||
        d.name_program,
      nameProgram: d.nombre_programa || d.name_program,
      categoria: formatCategoria(d.categoria),
      categoriaRaw: d.categoria || '',
      tipoContrato: formatTipoDocente(d.tipo_docente || d.tipoDocente),
      tipoDocenteRaw: d.tipo_docente || d.tipoDocente || '',
      activo: d.estado !== false,
      createdAt: d.created_at,
      rawObject: d,
    }))

    return [...coordsUnified, ...docsUnified]
  }, [coordinadores, docentes, facultadesList])

  // --- Filtros combinados ---
  const filteredProfiles = useMemo(() => {
    return unifiedList.filter(item => {
      // Sub-tab
      if (activeSubTab === 'docentes' && item.tipoRol !== 'DOCENTE') return false
      if (activeSubTab === 'coordinadores' && item.tipoRol !== 'COORDINADOR') return false

      // Estado
      if (filterEstado === 'activo' && !item.activo) return false
      if (filterEstado === 'inactivo' && item.activo) return false

      // Escuela (docentes) o Programa (coordinadores)
      if (activeSubTab === 'docentes') {
        if (filterEscuela && !(Array.isArray(item.escuelas) && item.escuelas.some(e => e.codigo === filterEscuela))) {
          return false
        }
      } else if (filterPrograma && item.codeProgram !== filterPrograma) {
        return false
      }

      // Categoría
      if (filterCategoria && item.categoria.toLowerCase() !== filterCategoria.toLowerCase()) return false

      // Búsqueda textual
      if (searchTerm.trim()) {
        const query = searchTerm.toLowerCase().trim()
        const matchName = item.nombre?.toLowerCase().includes(query)
        const matchId = item.identificacion?.toLowerCase().includes(query)
        const matchCode = item.codigo?.toLowerCase().includes(query)
        const matchEmailInst = item.correoInstitucional?.toLowerCase().includes(query)
        const matchEmailPers = item.correoPersonal?.toLowerCase().includes(query)
        const matchProg = item.nameProgram?.toLowerCase().includes(query)
        const matchFac = item.nombreFacultad?.toLowerCase().includes(query)
        const matchEsc = item.escuelasTexto?.toLowerCase().includes(query)
        return matchName || matchId || matchCode || matchEmailInst || matchEmailPers || matchProg || matchFac || matchEsc
      }

      return true
    })
  }, [unifiedList, activeSubTab, filterEstado, filterPrograma, filterEscuela, filterCategoria, searchTerm])

  // Paginación de tarjetas (24 por página) para evitar renderizar 200+ cards al tiempo
  const PAGE_SIZE = 24
  const [currentPage, setCurrentPage] = useState(1)
  useEffect(() => {
    setCurrentPage(1)
  }, [activeSubTab, filterEstado, filterPrograma, filterEscuela, filterCategoria, searchTerm])

  const totalPages = Math.max(1, Math.ceil(filteredProfiles.length / PAGE_SIZE))
  const safePage = Math.min(currentPage, totalPages)
  const paginatedProfiles = useMemo(() => {
    const start = (safePage - 1) * PAGE_SIZE
    return filteredProfiles.slice(start, start + PAGE_SIZE)
  }, [filteredProfiles, safePage])

  // --- Métricas de Resumen ---
  const metrics = useMemo(() => {
    const totalPersonal = unifiedList.length
    const totalDocs = docentes.length
    const docsActivos = docentes.filter(d => d.estado !== false).length
    const totalCoords = coordinadores.length
    const coordsActivos = coordinadores.filter(c => c.activo !== false).length
    const programsCovered = new Set(unifiedList.map(p => p.codeProgram).filter(Boolean)).size

    return {
      totalPersonal,
      totalDocs,
      docsActivos,
      totalCoords,
      coordsActivos,
      programsCovered,
    }
  }, [unifiedList, docentes, coordinadores])

  // --- Alternar Estado (Activo / Inactivo) ---
  const handleToggleEstado = async (profile, e) => {
    if (e) e.stopPropagation()
    const nuevoEstado = !profile.activo

    try {
      if (profile.tipoRol === 'COORDINADOR') {
        await toggleCoordinadorActivo(profile.rawId, nuevoEstado)
        setCoordinadores(prev =>
          prev.map(c => (c.id === profile.rawId ? { ...c, activo: nuevoEstado } : c))
        )
      } else {
        await toggleDocenteEstado(profile.rawId, nuevoEstado)
        setDocentes(prev =>
          prev.map(d => (d.id === profile.rawId ? { ...d, estado: nuevoEstado } : d))
        )
      }

      // Actualizar modal si está abierto para ese mismo perfil
      if (selectedProfile && selectedProfile.id === profile.id) {
        setSelectedProfile(prev => ({ ...prev, activo: nuevoEstado }))
      }

      if (onShowToast) {
        onShowToast(
          `${profile.tipoRol === 'COORDINADOR' ? 'Coordinador' : 'Docente'} marcado como ${nuevoEstado ? 'Activo' : 'Inactivo'
          }`,
          'success'
        )
      }
    } catch (err) {
      console.error('Error al alternar estado:', err)
      if (onShowToast) onShowToast('No se pudo actualizar el estado: ' + err.message, 'error')
    }
  }

  const handleOpenEvaluation = async (profile) => {
    setOpenActionsId(null)
    setEvaluationProfile(profile)
    setEvaluationCourses([])
    setEvaluationLoading(true)
    try {
      const periodos = await getPeriodos()
      const vigente = periodos.find(periodo => periodo.estado === ESTADOS_PERIODO.VIGENTE)
      if (!vigente) throw new Error('No hay un período académico vigente')
      setEvaluationPeriod(vigente)
      const cursos = await getEvaluacionesPorDocente(profile.rawId, vigente.id)
      setEvaluationCourses(Array.isArray(cursos)
        ? cursos.map(curso => ({ ...curso, calificacion: curso.calificacion ?? '' }))
        : [])
    } catch (error) {
      setEvaluationProfile(null)
      onShowToast?.(error.message || 'No fue posible cargar la calificación docente', 'error')
    } finally {
      setEvaluationLoading(false)
    }
  }

  const handleSaveEvaluation = async (event) => {
    event.preventDefault()
    if (!evaluationProfile || !evaluationPeriod || evaluationCourses.length === 0) {
      onShowToast?.('El docente no tiene asignaturas del período anterior para calificar', 'error')
      return
    }
    setEvaluationSaving(true)
    try {
      for (const curso of evaluationCourses) {
        const value = Number(curso.calificacion)
        if (!Number.isFinite(value) || value < 0 || value > 5) {
          throw new Error(`La calificación de ${curso.nombre_asignatura} debe estar entre 0 y 5`)
        }
        await guardarEvaluacionDocente(
          evaluationProfile.rawId,
          evaluationPeriod.id,
          curso.code_course,
          value,
        )
      }
      onShowToast?.(`Calificación guardada para ${evaluationProfile.nombre}`, 'success')
      setEvaluationProfile(null)
    } catch (error) {
      onShowToast?.(error.message || 'No fue posible guardar la calificación', 'error')
    } finally {
      setEvaluationSaving(false)
    }
  }

  // --- Manejo de Coordinador: Abrir Modal Crear / Editar ---
  const handleOpenCoordModal = (coord = null) => {
    setBusquedaDocenteCoord('')
    const docentesActivos = docentes.filter(d => d.estado !== false && d.activo !== false)
    if (coord) {
      setEditingCoord(coord)
      setCoordFormData({
        docente_id: coord.docente_id != null ? String(coord.docente_id) : '',
        correo_institucional: coord.correo_institucional || '',
        code_program: coord.code_program || '',
        activo: coord.activo !== false,
      })
    } else {
      setEditingCoord(null)
      const progInicial = programas[0] || null
      setCoordFormData({
        docente_id: docentesActivos[0]?.id != null ? String(docentesActivos[0].id) : '',
        correo_institucional: progInicial?.correo_coordinacion || '',
        code_program: progInicial?.code_program || '',
        activo: true,
      })
    }
    setIsCoordModalOpen(true)
  }

  // Guardar Coordinador
  const handleSaveCoordinador = async (e) => {
    e.preventDefault()
    if (!coordFormData.docente_id) {
      onShowToast?.('Debe seleccionar un docente de la plantilla', 'warning')
      return
    }
    if (!coordFormData.code_program) {
      onShowToast?.('Debe seleccionar el programa académico', 'warning')
      return
    }
    if (!coordFormData.correo_institucional.trim()) {
      onShowToast?.('El correo institucional de coordinación es obligatorio', 'warning')
      return
    }
    setSubmitting(true)
    try {
      const payload = {
        docente_id: Number(coordFormData.docente_id),
        code_program: coordFormData.code_program,
        correo_institucional: coordFormData.correo_institucional.trim().toLowerCase(),
        activo: Boolean(coordFormData.activo),
      }

      if (editingCoord) {
        const updated = await updateCoordinador(editingCoord.id, payload)
        setCoordinadores(prev => prev.map(c => (c.id === editingCoord.id ? updated : c)))
        if (onShowToast) onShowToast('Coordinador actualizado con éxito', 'success')
      } else {
        const created = await createCoordinador(payload)
        setCoordinadores(prev => [created, ...prev])
        if (onShowToast) onShowToast('Coordinador designado correctamente', 'success')
      }

      setIsCoordModalOpen(false)
      setEditingCoord(null)
    } catch (err) {
      console.error('Error al guardar coordinador:', err)
      if (onShowToast) onShowToast(err.message || 'Error al guardar coordinador', 'error')
    } finally {
      setSubmitting(false)
    }
  }

  // Eliminar Coordinador
  const handleDeleteCoordinador = async () => {
    if (!deletingCoord) return
    setSubmitting(true)
    try {
      await deleteCoordinador(deletingCoord.id)
      setCoordinadores(prev => prev.filter(c => c.id !== deletingCoord.id))
      if (onShowToast) onShowToast('Coordinador eliminado con éxito', 'success')
      setDeletingCoord(null)
    } catch (err) {
      console.error('Error al eliminar coordinador:', err)
      if (onShowToast) onShowToast(err.message || 'Error al eliminar', 'error')
    } finally {
      setSubmitting(false)
    }
  }

  // --- Manejo de Docente: Abrir Modal Crear / Editar ---
  const handleOpenDocenteModal = (docente = null) => {
    setEscuelaSearch('')
    if (docente) {
      setEditingDocente(docente)
      setDocenteFormData({
        nombres: docente.nombres || '',
        apellidos: docente.apellidos || '',
        tipo_documento: docente.tipo_documento || 'CC',
        numero_documento: docente.numero_documento || '',
        correo_institucional: docente.correo_institucional || '',
        telefono: docente.telefono || '',
        celular: docente.celular || '',
        direccion: docente.direccion || '',
        tipo_docente: docente.tipo_docente === 'CATEDRA' ? 'HORA_CATEDRA' : (docente.tipo_docente || ''),
        categoria: docente.categoria || '',
        codigos_escuelas: Array.isArray(docente.escuelas) ? docente.escuelas.map((e) => e.codigo) : [],
      })
    } else {
      setEditingDocente(null)
      setDocenteFormData({
        nombres: '',
        apellidos: '',
        tipo_documento: 'CC',
        numero_documento: '',
        correo_institucional: '',
        telefono: '',
        celular: '',
        direccion: '',
        tipo_docente: '',
        categoria: '',
        codigos_escuelas: [],
      })
    }
    setIsDocenteModalOpen(true)
  }

  // Guardar Docente
  const handleSaveDocente = async (e) => {
    e.preventDefault()
    if (docenteFormData.telefono.trim() && !/^[0-9]{7,10}$/.test(docenteFormData.telefono.trim())) {
      onShowToast?.('El teléfono fijo solo admite de 7 a 10 dígitos', 'warning')
      return
    }
    if (!docenteFormData.celular.trim()) {
      onShowToast?.('El celular es obligatorio', 'warning')
      return
    }
    if (!/^3[0-9]{9}$/.test(docenteFormData.celular.trim())) {
      onShowToast?.('El celular debe tener 10 dígitos y empezar por 3', 'warning')
      return
    }
    setSubmitting(true)
    try {
      const payload = {
        nombres: docenteFormData.nombres.trim(),
        apellidos: docenteFormData.apellidos.trim(),
        tipo_documento: docenteFormData.tipo_documento,
        numero_documento: docenteFormData.numero_documento.trim(),
        correo_institucional: docenteFormData.correo_institucional.trim().toLowerCase(),
        telefono: docenteFormData.telefono.trim() || null,
        celular: docenteFormData.celular.trim() || null,
        direccion: docenteFormData.direccion.trim() || null,
        tipo_docente: docenteFormData.tipo_docente || null,
        categoria: docenteFormData.categoria || null,
        codigos_escuelas: docenteFormData.codigos_escuelas,
      }

      if (editingDocente) {
        // El backend ignora los null; para borrar un dato opcional se envía cadena vacía.
        const changes = {
          ...payload,
          telefono: docenteFormData.telefono.trim(),
          celular: docenteFormData.celular.trim(),
          direccion: docenteFormData.direccion.trim(),
        }
        if (!changes.tipo_docente) delete changes.tipo_docente
        if (!changes.categoria) delete changes.categoria
        const updated = await updateDocente(editingDocente.id, changes)
        setDocentes(prev => prev.map(d => (d.id === editingDocente.id ? { ...d, ...updated } : d)))
        if (onShowToast) onShowToast('Docente actualizado con éxito', 'success')
      } else {
        const created = await createDocente(payload)
        setDocentes(prev => [created, ...prev])
        if (onShowToast) onShowToast('Docente registrado exitosamente', 'success')
      }
      setIsDocenteModalOpen(false)
      setEditingDocente(null)
    } catch (err) {
      console.error('Error al registrar docente:', err)
      if (onShowToast) onShowToast(err.message || 'Error al registrar docente', 'error')
    } finally {
      setSubmitting(false)
    }
  }

  // Auxiliar para iniciales
  const getInitials = (name) => {
    if (!name) return '?'
    const parts = name.trim().split(/\s+/)
    if (parts.length === 1) return parts[0].substring(0, 2).toUpperCase()
    return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase()
  }

  return (
    <div className="plantilla-container" style={{ padding: '1.5rem', maxWidth: '1400px', margin: '0 auto' }}>
      {/* 1. Header principal */}
      <div
        className="plantilla-header"
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'flex-start',
          flexWrap: 'wrap',
          gap: '1rem',
          marginBottom: '1.5rem',
        }}
      >
        <div>
          <h1
            style={{
              fontSize: '1.75rem',
              fontWeight: 700,
              color: '#f9fafb',
              display: 'flex',
              alignItems: 'center',
              gap: '0.75rem',
              margin: 0,
            }}
          >
            <Users size={28} style={{ color: '#9ca3af' }} />
            <span style={{ color: '#0f172a' }}>Plantilla de Personal Académico</span>
          </h1>
          <p style={{ color: '#475569', margin: '0.35rem 0 0 0', fontSize: '0.95rem' }}>
            Directorio y gestión unificada de perfiles de docentes y coordinadores registrados
          </p>
        </div>

        <div style={{ display: 'flex', gap: '0.75rem', flexWrap: 'wrap' }}>
          <button
            className="btn-secondary"
            onClick={loadAllData}
            title="Recargar plantilla"
            disabled={loading}
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: '0.5rem',
              backgroundColor: '#374151',
              color: '#f3f4f6',
              border: '1px solid #4b5563',
            }}
          >
            <RefreshCw size={16} className={loading ? 'spin' : ''} />
            <span>Actualizar</span>
          </button>

          <button
            type="button"
            className="btn-secondary"
            disabled={importandoCsv}
            onClick={abrirModalCsv}
            title="Subir archivo CSV de docentes para crear perfiles y usuarios automáticamente"
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: '0.5rem',
              backgroundColor: '#064e3b',
              color: '#a7f3d0',
              border: '1px solid #10b981',
            }}
          >
            {importandoCsv ? <RefreshCw size={16} className="spin" /> : <Upload size={16} />}
            <span>{importandoCsv ? 'Importando...' : 'Subir plantilla CSV'}</span>
          </button>

          <button
            className="btn-secondary"
            onClick={() => handleOpenDocenteModal(null)}
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: '0.5rem',
              backgroundColor: '#1e293b',
              color: '#93c5fd',
              border: '1px solid #3b82f6',
            }}
          >
            <Plus size={16} />
            <span>Nuevo Docente</span>
          </button>

          <button
            className="btn-primary"
            onClick={() => handleOpenCoordModal(null)}
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: '0.5rem',
              backgroundColor: '#475569',
              color: '#ffffff',
              border: '1px solid #64748b',
            }}
          >
            <Plus size={16} />
            <span>Nuevo Coordinador</span>
          </button>
        </div>
      </div>

      {/* 2. Tarjetas de Métricas (KPIs) */}
      <div
        className="metrics-grid"
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))',
          gap: '1rem',
          marginBottom: '1.75rem',
        }}
      >
        <div
          style={{
            backgroundColor: '#1f2937',
            border: '1px solid #374151',
            borderRadius: '10px',
            padding: '1.1rem 1.25rem',
            display: 'flex',
            alignItems: 'center',
            gap: '1rem',
          }}
        >
          <div
            style={{
              backgroundColor: '#374151',
              color: '#e5e7eb',
              width: '46px',
              height: '46px',
              borderRadius: '8px',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            <Users size={24} />
          </div>
          <div>
            <span style={{ fontSize: '0.8rem', color: '#9ca3af', textTransform: 'uppercase', letterSpacing: '0.05em' }}>
              Total Plantilla
            </span>
            <div style={{ fontSize: '1.6rem', fontWeight: 700, color: '#f9fafb' }}>
              {metrics.totalPersonal}
            </div>
            <span style={{ fontSize: '0.78rem', color: '#9ca3af' }}>Docentes y Coordinadores</span>
          </div>
        </div>

        <div
          style={{
            backgroundColor: '#1f2937',
            border: '1px solid #374151',
            borderRadius: '10px',
            padding: '1.1rem 1.25rem',
            display: 'flex',
            alignItems: 'center',
            gap: '1rem',
          }}
        >
          <div
            style={{
              backgroundColor: '#1e3a5f',
              color: '#60a5fa',
              width: '46px',
              height: '46px',
              borderRadius: '8px',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            <GraduationCap size={24} />
          </div>
          <div>
            <span style={{ fontSize: '0.8rem', color: '#9ca3af', textTransform: 'uppercase', letterSpacing: '0.05em' }}>
              Cuerpo Docente
            </span>
            <div style={{ fontSize: '1.6rem', fontWeight: 700, color: '#f9fafb' }}>
              {metrics.totalDocs}
            </div>
            <span style={{ fontSize: '0.78rem', color: '#10b981' }}>
              {metrics.docsActivos} activos • {metrics.totalDocs - metrics.docsActivos} inactivos
            </span>
          </div>
        </div>

        <div
          style={{
            backgroundColor: '#1f2937',
            border: '1px solid #374151',
            borderRadius: '10px',
            padding: '1.1rem 1.25rem',
            display: 'flex',
            alignItems: 'center',
            gap: '1rem',
          }}
        >
          <div
            style={{
              backgroundColor: '#3b2d54',
              color: '#c084fc',
              width: '46px',
              height: '46px',
              borderRadius: '8px',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            <Award size={24} />
          </div>
          <div>
            <span style={{ fontSize: '0.8rem', color: '#9ca3af', textTransform: 'uppercase', letterSpacing: '0.05em' }}>
              Coordinación
            </span>
            <div style={{ fontSize: '1.6rem', fontWeight: 700, color: '#f9fafb' }}>
              {metrics.totalCoords}
            </div>
            <span style={{ fontSize: '0.78rem', color: '#10b981' }}>
              {metrics.coordsActivos} activos • {metrics.totalCoords - metrics.coordsActivos} inactivos
            </span>
          </div>
        </div>

        <div
          style={{
            backgroundColor: '#1f2937',
            border: '1px solid #374151',
            borderRadius: '10px',
            padding: '1.1rem 1.25rem',
            display: 'flex',
            alignItems: 'center',
            gap: '1rem',
          }}
        >
          <div
            style={{
              backgroundColor: '#374151',
              color: '#d1d5db',
              width: '46px',
              height: '46px',
              borderRadius: '8px',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            <BookOpen size={24} />
          </div>
          <div>
            <span style={{ fontSize: '0.8rem', color: '#9ca3af', textTransform: 'uppercase', letterSpacing: '0.05em' }}>
              Programas Vinculados
            </span>
            <div style={{ fontSize: '1.6rem', fontWeight: 700, color: '#f9fafb' }}>
              {metrics.programsCovered}
            </div>
            <span style={{ fontSize: '0.78rem', color: '#9ca3af' }}>Con personal asignado</span>
          </div>
        </div>
      </div>

      {/* 3. Barra de Navegación por Sub-Pestañas */}
      <div
        style={{
          display: 'flex',
          borderBottom: '1px solid #374151',
          marginBottom: '1.25rem',
          gap: '0.5rem',
        }}
      >
        <button
          onClick={() => setActiveSubTab('docentes')}
          style={{
            border: 'none',
            borderBottom: activeSubTab === 'docentes' ? '2px solid #60a5fa' : '2px solid transparent',
            backgroundColor: activeSubTab === 'docentes' ? '#1e3a5f' : 'transparent',
            borderRadius: '8px 8px 0 0',
            color: activeSubTab === 'docentes' ? '#ffffff' : '#64748b',
            padding: '0.75rem 1.25rem',
            fontWeight: 600,
            cursor: 'pointer',
            fontSize: '0.95rem',
            display: 'flex',
            alignItems: 'center',
            gap: '0.5rem',
          }}
        >
          <GraduationCap size={18} />
          <span>Docentes ({docentes.length})</span>
        </button>

        <button
          onClick={() => setActiveSubTab('coordinadores')}
          style={{
            border: 'none',
            borderBottom: activeSubTab === 'coordinadores' ? '2px solid #c084fc' : '2px solid transparent',
            backgroundColor: activeSubTab === 'coordinadores' ? '#3b2d54' : 'transparent',
            borderRadius: '8px 8px 0 0',
            color: activeSubTab === 'coordinadores' ? '#ffffff' : '#64748b',
            padding: '0.75rem 1.25rem',
            fontWeight: 600,
            cursor: 'pointer',
            fontSize: '0.95rem',
            display: 'flex',
            alignItems: 'center',
            gap: '0.5rem',
          }}
        >
          <Award size={18} />
          <span>Coordinadores ({coordinadores.length})</span>
        </button>
      </div>

      {/* 4. Barra de Filtros y Búsqueda */}
      <div
        style={{
          backgroundColor: '#1f2937',
          border: '1px solid #374151',
          borderRadius: '10px',
          padding: '1rem',
          marginBottom: '1.5rem',
          display: 'flex',
          flexWrap: 'wrap',
          gap: '1rem',
          alignItems: 'center',
        }}
      >
        <div style={{ flex: '1 1 280px', position: 'relative' }}>
          <Search
            size={18}
            style={{
              position: 'absolute',
              left: '12px',
              top: '50%',
              transform: 'translateY(-50%)',
              color: '#9ca3af',
            }}
          />
          <input
            type="text"
            placeholder="Buscar por nombre, documento, código o correo..."
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            style={{
              width: '100%',
              padding: '0.55rem 0.75rem 0.55rem 2.4rem',
              backgroundColor: '#111827',
              border: '1px solid #374151',
              borderRadius: '6px',
              color: '#f9fafb',
              fontSize: '0.9rem',
            }}
          />
        </div>

        <div style={{ flex: '1 1 200px' }}>
          {activeSubTab === 'docentes' ? (
            <select
              value={filterEscuela}
              onChange={(e) => setFilterEscuela(e.target.value)}
              style={{
                width: '100%',
                padding: '0.55rem 0.75rem',
                backgroundColor: '#111827',
                border: '1px solid #374151',
                borderRadius: '6px',
                color: '#f9fafb',
                fontSize: '0.9rem',
              }}
            >
              <option value="">Todas las Escuelas</option>
              {escuelasList.map(esc => (
                <option key={esc.codigo} value={esc.codigo}>
                  {esc.codigo} - {esc.nombre}
                </option>
              ))}
            </select>
          ) : (
            <select
              value={filterPrograma}
              onChange={(e) => setFilterPrograma(e.target.value)}
              style={{
                width: '100%',
                padding: '0.55rem 0.75rem',
                backgroundColor: '#111827',
                border: '1px solid #374151',
                borderRadius: '6px',
                color: '#f9fafb',
                fontSize: '0.9rem',
              }}
            >
              <option value="">Todos los Programas</option>
              {programas.map(p => (
                <option key={p.code_program} value={p.code_program}>
                  {p.name_program} ({p.code_program})
                </option>
              ))}
            </select>
          )}
        </div>

        <div style={{ flex: '0 1 160px' }}>
          <select
            value={filterEstado}
            onChange={(e) => setFilterEstado(e.target.value)}
            style={{
              width: '100%',
              padding: '0.55rem 0.75rem',
              backgroundColor: '#111827',
              border: '1px solid #374151',
              borderRadius: '6px',
              color: '#f9fafb',
              fontSize: '0.9rem',
            }}
          >
            <option value="todos">Todos los Estados</option>
            <option value="activo">Solo Activos</option>
            <option value="inactivo">Solo Inactivos</option>
          </select>
        </div>

        <div style={{ flex: '0 1 160px' }}>
          <select
            value={filterCategoria}
            onChange={(e) => setFilterCategoria(e.target.value)}
            style={{
              width: '100%',
              padding: '0.55rem 0.75rem',
              backgroundColor: '#111827',
              border: '1px solid #374151',
              borderRadius: '6px',
              color: '#f9fafb',
              fontSize: '0.9rem',
            }}
          >
            <option value="">Todas las Categorías</option>
            {categoriasList.map(cat => (
              <option key={cat.id || cat.nombre} value={cat.nombre}>
                {cat.nombre}
              </option>
            ))}
          </select>
        </div>

        <div style={{ flex: '0 1 200px' }}>
          <select
            value={periodoId}
            onChange={(e) => setPeriodoId(e.target.value)}
            title="Período para la carga horaria de los docentes"
            style={{
              width: '100%',
              padding: '0.55rem 0.75rem',
              backgroundColor: '#111827',
              border: '1px solid #374151',
              borderRadius: '6px',
              color: '#f9fafb',
              fontSize: '0.9rem',
            }}
          >
            {periodos.length === 0 && <option value="">Sin períodos</option>}
            {periodos.map(p => (
              <option key={p.id} value={p.id}>
                {p.nombre}{p.vigente ? ' (vigente)' : ''}
              </option>
            ))}
          </select>
        </div>

        {(searchTerm || filterPrograma || filterEscuela || filterEstado !== 'todos' || filterCategoria) && (
          <button
            onClick={() => {
              setSearchTerm('')
              setFilterPrograma('')
              setFilterEscuela('')
              setFilterEstado('todos')
              setFilterCategoria('')
            }}
            style={{
              backgroundColor: '#374151',
              border: '1px solid #4b5563',
              color: '#e5e7eb',
              padding: '0.55rem 0.85rem',
              borderRadius: '6px',
              cursor: 'pointer',
              fontSize: '0.85rem',
            }}
          >
            Limpiar filtros
          </button>
        )}
      </div>

      {/* 5. Contador de Resultados y Paginación superior */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1rem', flexWrap: 'wrap', gap: '0.5rem' }}>
        <span style={{ fontSize: '0.88rem', color: '#9ca3af' }}>
          Mostrando <strong>{paginatedProfiles.length}</strong> de <strong>{filteredProfiles.length}</strong> registros filtrados ({unifiedList.length} en total)
        </span>
        {totalPages > 1 && (
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem' }}>
            <button
              type="button"
              className="btn-secondary btn-sm"
              disabled={safePage <= 1}
              onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
            >
              Anterior
            </button>
            <span style={{ fontSize: '0.84rem', color: '#d1d5db' }}>
              Página <strong>{safePage}</strong> de {totalPages}
            </span>
            <button
              type="button"
              className="btn-secondary btn-sm"
              disabled={safePage >= totalPages}
              onClick={() => setCurrentPage((p) => Math.min(totalPages, p + 1))}
            >
              Siguiente
            </button>
          </div>
        )}
      </div>

      {/* 6. Listado / Grid de Tarjetas de Perfil */}
      {loading ? (
        <div style={{ textAlign: 'center', padding: '3rem', color: '#9ca3af' }}>
          <div className="spinner" style={{ margin: '0 auto 1rem auto' }}></div>
          <p>Cargando información de plantilla docente y coordinadores...</p>
        </div>
      ) : filteredProfiles.length === 0 ? (
        <div
          style={{
            backgroundColor: '#1f2937',
            border: '1px dashed #374151',
            borderRadius: '10px',
            padding: '3rem',
            textAlign: 'center',
            color: '#9ca3af',
          }}
        >
          <UserX size={48} style={{ margin: '0 auto 1rem auto', opacity: 0.5 }} />
          <h3 style={{ color: '#f3f4f6', margin: '0 0 0.5rem 0' }}>No se encontraron registros</h3>
          <p style={{ margin: 0 }}>
            {searchTerm || filterPrograma || filterEscuela || filterEstado !== 'todos'
              ? 'Intenta ajustar los filtros de búsqueda para ver más resultados.'
              : 'Aún no hay personal registrado en este módulo.'}
          </p>
        </div>
      ) : (
        <>
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fill, minmax(min(100%, 340px), 1fr))',
            gap: '1.25rem',
          }}
        >
          {paginatedProfiles.map(profile => {
            const isCoord = profile.tipoRol === 'COORDINADOR'
            const roleColor = isCoord ? '#c084fc' : '#60a5fa'
            const roleBg = isCoord ? '#3b2d54' : '#1e3a5f'

            return (
              <div
                key={profile.id}
                style={{
                  backgroundColor: '#1f2937',
                  border: '1px solid #374151',
                  borderRadius: '10px',
                  padding: '1.25rem',
                  display: 'flex',
                  flexDirection: 'column',
                  justifyContent: 'space-between',
                  boxShadow: '0 4px 6px -1px rgba(0, 0, 0, 0.2)',
                  transition: 'transform 0.15s ease, border-color 0.15s ease',
                }}
              >
                {/* Cabecera de la Tarjeta */}
                <div>
                  <div style={{ display: 'flex', alignItems: 'flex-start', gap: '0.85rem', marginBottom: '1rem' }}>
                    {/* Avatar */}
                    <div
                      style={{
                        width: '46px',
                        height: '46px',
                        borderRadius: '50%',
                        backgroundColor: roleBg,
                        color: roleColor,
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        fontWeight: 700,
                        fontSize: '1rem',
                        flexShrink: 0,
                        border: `1px solid ${roleColor}40`,
                      }}
                    >
                      {getInitials(profile.nombre)}
                    </div>

                    <div style={{ flex: 1, minWidth: 0 }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap' }}>
                        {/* Badge de Rol */}
                        <span
                          style={{
                            fontSize: '0.7rem',
                            fontWeight: 700,
                            letterSpacing: '0.05em',
                            padding: '0.15rem 0.5rem',
                            borderRadius: '4px',
                            backgroundColor: roleBg,
                            color: roleColor,
                          }}
                        >
                          {isCoord ? 'COORDINADOR' : 'DOCENTE'}
                        </span>

                        {/* Badge Estado */}
                        <button
                          onClick={(e) => handleToggleEstado(profile, e)}
                          title="Haga clic para alternar estado"
                          style={{
                            display: 'inline-flex',
                            alignItems: 'center',
                            gap: '0.3rem',
                            fontSize: '0.72rem',
                            fontWeight: 600,
                            padding: '0.15rem 0.5rem',
                            borderRadius: '12px',
                            border: profile.activo ? '1px solid #059669' : '1px solid #4b5563',
                            backgroundColor: profile.activo ? '#064e3b' : '#374151',
                            color: profile.activo ? '#34d399' : '#9ca3af',
                            cursor: 'pointer',
                            transition: 'all 0.15s ease',
                          }}
                        >
                          <span
                            style={{
                              width: '6px',
                              height: '6px',
                              borderRadius: '50%',
                              backgroundColor: profile.activo ? '#10b981' : '#9ca3af',
                            }}
                          ></span>
                          <span>{profile.activo ? 'Activo' : 'Inactivo'}</span>
                        </button>
                      </div>

                      <h3
                        style={{
                          margin: '0.35rem 0 0 0',
                          fontSize: '1.05rem',
                          fontWeight: 600,
                          color: '#f9fafb',
                          whiteSpace: 'nowrap',
                          overflow: 'hidden',
                          textOverflow: 'ellipsis',
                        }}
                        title={profile.nombre}
                      >
                        {profile.nombre}
                      </h3>
                    </div>
                  </div>

                  {/* Datos del Perfil */}
                  <div
                    style={{
                      display: 'flex',
                      flexDirection: 'column',
                      gap: '0.5rem',
                      fontSize: '0.85rem',
                      color: '#d1d5db',
                      backgroundColor: '#111827',
                      padding: '0.85rem',
                      borderRadius: '8px',
                      border: '1px solid #374151',
                      marginBottom: '1rem',
                    }}
                  >
                    <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                      <span style={{ color: '#9ca3af' }}>N. Documento:</span>
                      <span style={{ fontWeight: 500, color: '#f3f4f6' }}>
                        {profile.identificacion}
                      </span>
                    </div>

                    {profile.codigo && (
                      <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                        <span style={{ color: '#9ca3af' }}>Cód. Docente:</span>
                        <span style={{ fontWeight: 500, color: '#93c5fd' }}>{profile.codigo}</span>
                      </div>
                    )}

                    <div style={{ display: 'flex', justifyContent: 'space-between', gap: '0.5rem' }}>
                      <span style={{ color: '#9ca3af', flexShrink: 0 }}>{isCoord ? 'Programa:' : 'Escuelas:'}</span>
                      <span
                        style={{
                          fontWeight: 500,
                          color: '#f3f4f6',
                          textAlign: 'right',
                          whiteSpace: 'nowrap',
                          overflow: 'hidden',
                          textOverflow: 'ellipsis',
                        }}
                        title={isCoord ? (profile.nameProgram || 'Sin asignar') : (profile.escuelasTexto || 'Sin escuelas asignadas')}
                      >
                        {isCoord ? (profile.nameProgram || 'Sin programa asignado') : (profile.escuelasTexto || 'Sin escuelas asignadas')}
                      </span>
                    </div>

                    <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                      <span style={{ color: '#9ca3af' }}>Categoría:</span>
                      <span
                        style={{
                          fontWeight: 500,
                          padding: '0.05rem 0.4rem',
                          borderRadius: '4px',
                          backgroundColor: '#374151',
                          color: '#e5e7eb',
                          fontSize: '0.78rem',
                        }}
                      >
                        {profile.categoria}
                      </span>
                    </div>

                    <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                      <span style={{ color: '#9ca3af' }}>Contrato / Tipo:</span>
                      <span style={{ fontWeight: 500, color: '#e5e7eb', fontSize: '0.82rem' }}>
                        {profile.tipoContrato}
                      </span>
                    </div>

                    {!isCoord && periodoId && (() => {
                      const totalHoras = cargaPorDocente[profile.rawId]?.total_horas ?? 0
                      const limiteDoc = cargaPorDocente[profile.rawId]?.limite ?? limiteCarga
                      const periodoActualEsVigente = periodos.some(
                        p => String(p.id) === String(periodoId) && (p.vigente || p.estado === ESTADOS_PERIODO.VIGENTE)
                      )
                      const franjasDoc = disponibilidadesPorDocente[profile.rawId]
                      const tieneDisponibilidad = Array.isArray(franjasDoc) && franjasDoc.length > 0
                      return (
                        <>
                          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '0.5rem' }}>
                            <span style={{ color: '#9ca3af', flexShrink: 0 }}>Carga:</span>
                            <CargaBarra total={totalHoras} limite={limiteDoc} />
                          </div>
                          {periodoActualEsVigente && dispCargada && !tieneDisponibilidad && (
                            <div
                              style={{
                                display: 'inline-flex',
                                alignItems: 'center',
                                gap: '0.35rem',
                                marginTop: '0.15rem',
                                padding: '0.28rem 0.55rem',
                                borderRadius: '6px',
                                backgroundColor: 'rgba(245, 158, 11, 0.14)',
                                border: '1px solid rgba(245, 158, 11, 0.35)',
                                color: '#fbbf24',
                                fontSize: '0.76rem',
                                fontWeight: 600,
                              }}
                            >
                              <AlertTriangle size={13} style={{ flexShrink: 0 }} />
                              <span>Falta registrar disponibilidad para este período</span>
                            </div>
                          )}
                        </>
                      )
                    })()}

                    <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', marginTop: '0.2rem' }}>
                      <Mail size={14} style={{ color: '#9ca3af', flexShrink: 0 }} />
                      <a
                        href={`mailto:${profile.correoInstitucional}`}
                        style={{
                          color: '#93c5fd',
                          textDecoration: 'none',
                          whiteSpace: 'nowrap',
                          overflow: 'hidden',
                          textOverflow: 'ellipsis',
                        }}
                        title={profile.correoInstitucional}
                      >
                        {profile.correoInstitucional}
                      </a>
                    </div>

                    {!isCoord && (
                      <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
                        <MapPin size={14} style={{ color: '#9ca3af', flexShrink: 0 }} />
                        <span
                          style={{
                            color: profile.direccion ? '#f3f4f6' : '#9ca3af',
                            whiteSpace: 'nowrap',
                            overflow: 'hidden',
                            textOverflow: 'ellipsis',
                          }}
                          title={profile.direccion || 'Sin dirección registrada'}
                        >
                          {profile.direccion || 'Sin dirección registrada'}
                        </span>
                      </div>
                    )}
                  </div>
                </div>

                {/* Acciones de la Tarjeta */}
                <div
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    paddingTop: '0.75rem',
                    borderTop: '1px solid #374151',
                    gap: '0.5rem',
                  }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem', flexWrap: 'wrap' }}>
                    <button
                      className="btn-secondary"
                      onClick={() => setSelectedProfile(profile)}
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        gap: '0.4rem',
                        padding: '0.4rem 0.75rem',
                        fontSize: '0.82rem',
                        backgroundColor: '#374151',
                        color: '#f9fafb',
                        border: '1px solid #4b5563',
                      }}
                    >
                      <Eye size={14} />
                      <span>Ver Perfil</span>
                    </button>

                    {!isCoord && onRegistrarDisponibilidad && (
                      <div style={{ position: 'relative' }}>
                        <button
                          type="button"
                          className="btn-secondary"
                          disabled={!profile.activo}
                          aria-haspopup="menu"
                          aria-expanded={openActionsId === profile.id}
                          onClick={() => setOpenActionsId(current => current === profile.id ? null : profile.id)}
                          title={profile.activo ? 'Más acciones para este docente' : 'El docente debe estar activo para registrar disponibilidad'}
                          style={{
                            display: 'flex',
                            alignItems: 'center',
                            gap: '0.4rem',
                            padding: '0.4rem 0.75rem',
                            fontSize: '0.82rem',
                            backgroundColor: '#374151',
                            color: profile.activo ? '#f9fafb' : '#9ca3af',
                            border: '1px solid #4b5563',
                            opacity: profile.activo ? 1 : 0.55,
                            cursor: profile.activo ? 'pointer' : 'not-allowed',
                          }}
                        >
                          <span>Acciones</span>
                          <ChevronDown size={14} />
                        </button>

                        {openActionsId === profile.id && profile.activo && (
                          <div
                            role="menu"
                            style={{
                              position: 'absolute',
                              top: 'calc(100% + 6px)',
                              right: 0,
                              zIndex: 30,
                              minWidth: '205px',
                              padding: '0.35rem',
                              border: '1px solid #4b5563',
                              borderRadius: '8px',
                              backgroundColor: '#111827',
                              boxShadow: '0 12px 24px rgba(0,0,0,0.28)',
                            }}
                          >
                            <button
                              type="button"
                              role="menuitem"
                              onClick={() => {
                                setOpenActionsId(null)
                                onRegistrarDisponibilidad({ id: profile.rawId, nombre: profile.nombre })
                              }}
                              style={{
                                display: 'flex',
                                alignItems: 'center',
                                gap: '0.55rem',
                                width: '100%',
                                padding: '0.6rem 0.65rem',
                                border: 0,
                                borderRadius: '6px',
                                background: 'transparent',
                                color: '#e5e7eb',
                                textAlign: 'left',
                                fontSize: '0.82rem',
                                cursor: 'pointer',
                              }}
                              onMouseEnter={(event) => { event.currentTarget.style.backgroundColor = '#1f2937' }}
                              onMouseLeave={(event) => { event.currentTarget.style.backgroundColor = 'transparent' }}
                            >
                              <CalendarPlus size={15} />
                              <span>Registrar disponibilidad</span>
                            </button>

                            <button
                              type="button"
                              role="menuitem"
                              onClick={() => handleOpenEvaluation(profile)}
                              style={{
                                display: 'flex',
                                alignItems: 'center',
                                gap: '0.55rem',
                                width: '100%',
                                padding: '0.6rem 0.65rem',
                                border: 0,
                                borderRadius: '6px',
                                background: 'transparent',
                                color: '#e5e7eb',
                                textAlign: 'left',
                                fontSize: '0.82rem',
                                cursor: 'pointer',
                              }}
                              onMouseEnter={(event) => { event.currentTarget.style.backgroundColor = '#1f2937' }}
                              onMouseLeave={(event) => { event.currentTarget.style.backgroundColor = 'transparent' }}
                            >
                              <Star size={15} />
                              <span>Evaluar docente</span>
                            </button>
                          </div>
                        )}
                      </div>
                    )}
                  </div>

                  {!isCoord && (
                    <div style={{ display: 'flex', gap: '0.4rem' }}>
                      <button
                        className="btn-secondary"
                        onClick={() => handleOpenDocenteModal(profile.rawObject)}
                        title="Editar docente"
                        style={{
                          padding: '0.4rem 0.6rem',
                          backgroundColor: '#374151',
                          color: '#e5e7eb',
                          border: '1px solid #4b5563',
                        }}
                      >
                        <Edit2 size={14} />
                      </button>
                    </div>
                  )}

                  {isCoord && (
                    <div style={{ display: 'flex', gap: '0.4rem' }}>
                      <button
                        className="btn-secondary"
                        onClick={() => handleOpenCoordModal(profile.rawObject)}
                        title="Editar coordinador"
                        style={{
                          padding: '0.4rem 0.6rem',
                          backgroundColor: '#374151',
                          color: '#e5e7eb',
                          border: '1px solid #4b5563',
                        }}
                      >
                        <Edit2 size={14} />
                      </button>
                    </div>
                  )}
                </div>
              </div>
            )
          })}
        </div>
        {totalPages > 1 && (
          <div style={{ display: 'flex', justifyContent: 'center', alignItems: 'center', gap: '0.6rem', marginTop: '1.25rem' }}>
            <button
              type="button"
              className="btn-secondary btn-sm"
              disabled={safePage <= 1}
              onClick={() => { setCurrentPage((p) => Math.max(1, p - 1)); window.scrollTo({ top: 0, behavior: 'smooth' }) }}
            >
              Anterior
            </button>
            <span style={{ fontSize: '0.86rem', color: '#d1d5db' }}>
              Página <strong>{safePage}</strong> de {totalPages}
            </span>
            <button
              type="button"
              className="btn-secondary btn-sm"
              disabled={safePage >= totalPages}
              onClick={() => { setCurrentPage((p) => Math.min(totalPages, p + 1)); window.scrollTo({ top: 0, behavior: 'smooth' }) }}
            >
              Siguiente
            </button>
          </div>
        )}
        </>
      )}

      {evaluationProfile && (
        <div className="modal-backdrop" onClick={() => !evaluationSaving && setEvaluationProfile(null)}>
          <div
            className="modal-card"
            onClick={(event) => event.stopPropagation()}
            style={{
              maxWidth: '480px',
              backgroundColor: '#1f2937',
              border: '1px solid #374151',
              color: '#f9fafb',
              borderRadius: '12px',
            }}
          >
            <div className="modal-header" style={{ borderBottom: '1px solid #374151' }}>
              <div>
                <h3 style={{ margin: 0, display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                  <Star size={19} color="#fbbf24" fill="#fbbf24" />
                  Calificación docente
                </h3>
                <p style={{ margin: '0.35rem 0 0', color: '#9ca3af', fontSize: '0.85rem' }}>
                  {evaluationProfile.nombre}
                </p>
              </div>
              <button
                type="button"
                className="btn-icon"
                onClick={() => setEvaluationProfile(null)}
                disabled={evaluationSaving}
                aria-label="Cerrar"
              >
                <XCircle size={18} />
              </button>
            </div>

            <form onSubmit={handleSaveEvaluation}>
              <div className="modal-body" style={{ padding: '1.25rem 1.5rem' }}>
                {evaluationLoading ? (
                  <p style={{ color: '#9ca3af' }}>Cargando información de evaluación...</p>
                ) : (
                  <>
                    <p style={{ color: '#d1d5db', fontSize: '0.88rem', marginTop: 0 }}>
                      La calificación se guardará para las asignaturas dictadas en el período anterior
                      al período vigente.
                    </p>
                    <p style={{ color: '#e5e7eb', fontWeight: 600 }}>
                      Período vigente: <span style={{ fontWeight: 400 }}>{evaluationPeriod?.nombre || 'Sin período'}</span>
                    </p>
                    {evaluationCourses.length === 0 ? (
                      <p style={{ color: '#fca5a5' }}>No hay asignaturas dictadas en el período anterior.</p>
                    ) : evaluationCourses.map((curso, index) => (
                      <label key={curso.code_course} style={{ display: 'grid', gap: '0.4rem', color: '#e5e7eb', fontWeight: 600, marginTop: index ? '0.8rem' : 0 }}>
                        {curso.code_course} - {curso.nombre_asignatura}
                        <input
                          type="number"
                          min="0"
                          max="5"
                          step="0.01"
                          required
                          value={curso.calificacion}
                          onChange={(event) => setEvaluationCourses(current => current.map(item =>
                            item.code_course === curso.code_course
                              ? { ...item, calificacion: event.target.value }
                              : item
                          ))}
                          placeholder="Ej. 4.50"
                        />
                      </label>
                    ))}
                  </>
                )}
              </div>
              {!evaluationLoading && (
                <div className="modal-footer" style={{ borderTop: '1px solid #374151' }}>
                  <button type="button" className="btn-secondary" onClick={() => setEvaluationProfile(null)} disabled={evaluationSaving}>
                    Cancelar
                  </button>
                  <button type="submit" className="btn-primary" disabled={evaluationSaving || !evaluationPeriod}>
                    {evaluationSaving ? 'Guardando...' : 'Guardar calificación'}
                  </button>
                </div>
              )}
            </form>
          </div>
        </div>
      )}

      {/* 7. MODAL DE PERFIL COMPLETO */}
      {selectedProfile && (
        <div className="modal-backdrop">
          <div
            className="modal-card"
            style={{
              maxWidth: '650px',
              backgroundColor: '#1f2937',
              border: '1px solid #374151',
              color: '#f9fafb',
              borderRadius: '12px',
            }}
          >
            {/* Header del modal */}
            <div
              className="modal-header"
              style={{
                borderBottom: '1px solid #374151',
                padding: '1.25rem 1.5rem',
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                backgroundColor: '#1f2937',
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.85rem' }}>
                <div
                  style={{
                    width: '44px',
                    height: '44px',
                    borderRadius: '50%',
                    backgroundColor: selectedProfile.tipoRol === 'COORDINADOR' ? '#3b2d54' : '#1e3a5f',
                    color: selectedProfile.tipoRol === 'COORDINADOR' ? '#c084fc' : '#60a5fa',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    fontWeight: 700,
                  }}
                >
                  {getInitials(selectedProfile.nombre)}
                </div>
                <div>
                  <h3 style={{ margin: 0, fontSize: '1.2rem', color: '#f9fafb' }}>
                    {selectedProfile.nombre}
                  </h3>
                  <div style={{ display: 'flex', gap: '0.5rem', marginTop: '0.2rem', alignItems: 'center' }}>
                    <span
                      style={{
                        fontSize: '0.72rem',
                        fontWeight: 700,
                        padding: '0.1rem 0.45rem',
                        borderRadius: '4px',
                        backgroundColor: selectedProfile.tipoRol === 'COORDINADOR' ? '#3b2d54' : '#1e3a5f',
                        color: selectedProfile.tipoRol === 'COORDINADOR' ? '#c084fc' : '#60a5fa',
                      }}
                    >
                      {selectedProfile.tipoRol}
                    </span>
                    <span
                      style={{
                        fontSize: '0.72rem',
                        fontWeight: 600,
                        color: selectedProfile.activo ? '#34d399' : '#9ca3af',
                      }}
                    >
                      • {selectedProfile.activo ? 'Registrado y Activo' : 'Inactivo en el Sistema'}
                    </span>
                  </div>
                </div>
              </div>
              <button
                className="btn-close"
                onClick={() => setSelectedProfile(null)}
                style={{ color: '#9ca3af', background: 'none', border: 'none', fontSize: '1.5rem', cursor: 'pointer' }}
              >
                ✕
              </button>
            </div>

            {/* Body del modal */}
            <div className="modal-body" style={{ padding: '1.5rem', display: 'flex', flexDirection: 'column', gap: '1.25rem' }}>
              {/* Sección: Identificación */}
              <div>
                <h4
                  style={{
                    fontSize: '0.85rem',
                    color: '#9ca3af',
                    textTransform: 'uppercase',
                    letterSpacing: '0.05em',
                    marginBottom: '0.6rem',
                    borderBottom: '1px solid #374151',
                    paddingBottom: '0.35rem',
                  }}
                >
                  Datos de Identificación
                </h4>
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: '0.85rem', fontSize: '0.9rem' }}>
                  <div>
                    <span style={{ color: '#9ca3af', display: 'block', fontSize: '0.78rem' }}>N. Documento</span>
                    <strong style={{ color: '#f3f4f6' }}>
                      {selectedProfile.identificacion}
                    </strong>
                  </div>
                  {selectedProfile.codigo && (
                    <div>
                      <span style={{ color: '#9ca3af', display: 'block', fontSize: '0.78rem' }}>Código Docente Univalle</span>
                      <strong style={{ color: '#93c5fd' }}>{selectedProfile.codigo}</strong>
                    </div>
                  )}
                  <div>
                    <span style={{ color: '#9ca3af', display: 'block', fontSize: '0.78rem' }}>Estado en el Sistema</span>
                    <span
                      style={{
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: '0.35rem',
                        padding: '0.15rem 0.5rem',
                        borderRadius: '6px',
                        backgroundColor: selectedProfile.activo ? '#064e3b' : '#374151',
                        color: selectedProfile.activo ? '#34d399' : '#9ca3af',
                        fontSize: '0.8rem',
                        fontWeight: 600,
                        marginTop: '0.2rem',
                      }}
                    >
                      {selectedProfile.activo ? <CheckCircle2 size={13} /> : <XCircle size={13} />}
                      {selectedProfile.activo ? 'Activo' : 'Inactivo'}
                    </span>
                  </div>
                </div>
              </div>

              {/* Sección: Vinculación Académica */}
              <div>
                <h4
                  style={{
                    fontSize: '0.85rem',
                    color: '#9ca3af',
                    textTransform: 'uppercase',
                    letterSpacing: '0.05em',
                    marginBottom: '0.6rem',
                    borderBottom: '1px solid #374151',
                    paddingBottom: '0.35rem',
                  }}
                >
                  Vinculación Académica y Contratación
                </h4>
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: '0.85rem', fontSize: '0.9rem' }}>
                  <div style={{ gridColumn: 'span 2' }}>
                    <span style={{ color: '#9ca3af', display: 'block', fontSize: '0.78rem' }}>
                      {selectedProfile.tipoRol === 'COORDINADOR' ? 'Programa Académico' : 'Escuelas / Unidades Académicas'}
                    </span>
                    <strong style={{ color: '#f3f4f6' }}>
                      {selectedProfile.tipoRol === 'COORDINADOR'
                        ? (selectedProfile.nameProgram ? `${selectedProfile.nameProgram} (${selectedProfile.codeProgram})` : 'Sin programa académico asignado')
                        : (selectedProfile.escuelasTexto || 'Sin escuelas asignadas')}
                    </strong>
                  </div>
                  <div>
                    <span style={{ color: '#9ca3af', display: 'block', fontSize: '0.78rem' }}>Categoría (Escalafón)</span>
                    <strong style={{ color: '#f3f4f6' }}>{selectedProfile.categoria}</strong>
                  </div>
                  <div>
                    <span style={{ color: '#9ca3af', display: 'block', fontSize: '0.78rem' }}>Tipo de Contrato / Dedicación</span>
                    <strong style={{ color: '#f3f4f6' }}>{selectedProfile.tipoContrato}</strong>
                  </div>
                </div>
              </div>

              {/* Sección: Información de Contacto */}
              <div>
                <h4
                  style={{
                    fontSize: '0.85rem',
                    color: '#9ca3af',
                    textTransform: 'uppercase',
                    letterSpacing: '0.05em',
                    marginBottom: '0.6rem',
                    borderBottom: '1px solid #374151',
                    paddingBottom: '0.35rem',
                  }}
                >
                  Información de Contacto
                </h4>
                <div style={{ display: 'flex', flexDirection: 'column', gap: '0.6rem', fontSize: '0.9rem' }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                    <Mail size={16} style={{ color: '#9ca3af' }} />
                    <span style={{ color: '#9ca3af' }}>Institucional:</span>
                    <a
                      href={`mailto:${selectedProfile.correoInstitucional}`}
                      style={{ color: '#93c5fd', textDecoration: 'none' }}
                    >
                      {selectedProfile.correoInstitucional}
                    </a>
                  </div>
                  {selectedProfile.correoPersonal && (
                    <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                      <Mail size={16} style={{ color: '#9ca3af' }} />
                      <span style={{ color: '#9ca3af' }}>Personal:</span>
                      <a
                        href={`mailto:${selectedProfile.correoPersonal}`}
                        style={{ color: '#93c5fd', textDecoration: 'none' }}
                      >
                        {selectedProfile.correoPersonal}
                      </a>
                    </div>
                  )}
                  {selectedProfile.telefono && (
                    <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                      <Phone size={16} style={{ color: '#9ca3af' }} />
                      <span style={{ color: '#9ca3af' }}>Teléfono fijo:</span>
                      <a
                        href={`tel:${selectedProfile.telefono}`}
                        style={{ color: '#93c5fd', textDecoration: 'none' }}
                      >
                        {selectedProfile.telefono}
                      </a>
                    </div>
                  )}

                  {selectedProfile.celular && (
                    <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                      <Phone size={16} style={{ color: '#9ca3af' }} />
                      <span style={{ color: '#9ca3af' }}>Celular:</span>
                      <a
                        href={`tel:${selectedProfile.celular}`}
                        style={{ color: '#93c5fd', textDecoration: 'none' }}
                      >
                        {selectedProfile.celular}
                      </a>
                    </div>
                  )}

                  {selectedProfile.tipoRol === 'DOCENTE' && (
                    <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                      <MapPin size={16} style={{ color: '#9ca3af' }} />
                      <span style={{ color: '#9ca3af' }}>Dirección:</span>
                      <span style={{ color: '#f3f4f6' }}>
                        {selectedProfile.direccion || 'Sin registrar'}
                      </span>
                    </div>
                  )}
                </div>
              </div>

              {selectedProfile.tipoRol === 'DOCENTE' && (
                <div>
                  <h4
                    style={{
                      fontSize: '0.85rem',
                      color: '#9ca3af',
                      textTransform: 'uppercase',
                      letterSpacing: '0.05em',
                      marginBottom: '0.6rem',
                      borderBottom: '1px solid #374151',
                      paddingBottom: '0.35rem',
                    }}
                  >
                    Carga horaria
                  </h4>
                  <CargaDocente docenteId={selectedProfile.rawId} periodoId={periodoId} />

                  <AccesoExtraordinario
                    docenteId={selectedProfile.rawId}
                    docenteNombre={selectedProfile.nombre}
                    onShowToast={onShowToast}
                  />
                </div>
              )}

              {/* Evaluación docente */}
              {selectedProfile.tipoRol === 'DOCENTE' && (
                <div>
                  <h4
                    style={{
                      fontSize: '0.85rem',
                      color: '#9ca3af',
                      textTransform: 'uppercase',
                      letterSpacing: '0.05em',
                      marginBottom: '0.6rem',
                      borderBottom: '1px solid #374151',
                      paddingBottom: '0.35rem',
                    }}
                  >
                    Evaluación Docente Registrada
                  </h4>
                  <p style={{ color: '#9ca3af', fontSize: '0.85rem', margin: 0, fontStyle: 'italic' }}>
                    Las calificaciones se administran por asignatura desde el menú Acciones.
                  </p>
                </div>
              )}
            </div>

            {/* Footer del modal */}
            <div
              className="modal-footer"
              style={{
                borderTop: '1px solid #374151',
                backgroundColor: '#1f2937',
                padding: '1rem 1.5rem',
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
              }}
            >
              <button
                className="btn-secondary"
                onClick={(e) => handleToggleEstado(selectedProfile, e)}
                style={{
                  backgroundColor: selectedProfile.activo ? '#374151' : '#064e3b',
                  color: selectedProfile.activo ? '#e5e7eb' : '#34d399',
                  border: '1px solid #4b5563',
                }}
              >
                {selectedProfile.activo ? 'Marcar como Inactivo' : 'Activar Perfil'}
              </button>

              <button
                className="btn-primary"
                onClick={() => setSelectedProfile(null)}
                style={{ backgroundColor: '#475569', border: '1px solid #64748b' }}
              >
                Cerrar
              </button>
            </div>
          </div>
        </div>
      )}

      {/* 8. MODAL DE CREACIÓN / EDICIÓN DE COORDINADOR */}
      {isCoordModalOpen && (
        <div className="modal-backdrop">
          <div
            className="modal-card"
            style={{
              maxWidth: '560px',
              backgroundColor: '#1f2937',
              border: '1px solid #374151',
              color: '#f9fafb',
            }}
          >
            <div className="modal-header" style={{ borderBottom: '1px solid #374151' }}>
              <h3 style={{ margin: 0, color: '#f9fafb' }}>
                {editingCoord ? 'Editar Coordinador de Programa' : 'Registrar Nuevo Coordinador'}
              </h3>
              <button
                className="btn-close"
                onClick={() => setIsCoordModalOpen(false)}
                style={{ color: '#9ca3af', background: 'none', border: 'none', fontSize: '1.5rem', cursor: 'pointer' }}
              >
                ✕
              </button>
            </div>

            <form onSubmit={handleSaveCoordinador}>
              <div className="modal-body" style={{ display: 'flex', flexDirection: 'column', gap: '0.9rem' }}>
                <p style={{ margin: 0, fontSize: '0.82rem', color: '#9ca3af' }}>
                  Seleccione el docente que asumirá la coordinación del programa y el correo institucional de coordinación asociado.
                </p>

                {/* Docente designado */}
                <div className="form-group">
                  <label style={{ color: '#e5e7eb' }}>Docente designado como Coordinador *</label>
                  <input
                    type="text"
                    placeholder="Buscar docente por nombre, documento o correo..."
                    value={busquedaDocenteCoord}
                    onChange={(e) => setBusquedaDocenteCoord(e.target.value)}
                    style={{ backgroundColor: '#111827', border: '1px solid #374151', color: '#f9fafb', marginBottom: '0.45rem' }}
                  />
                  {(() => {
                    const activos = docentes.filter(d => d.estado !== false && d.activo !== false)
                    const sel = coordFormData.docente_id
                      ? activos.find(d => String(d.id) === String(coordFormData.docente_id))
                      : null
                    const q = busquedaDocenteCoord.trim().toLowerCase()
                    const filtrados = q
                      ? activos.filter(d =>
                          `${d.nombres || ''} ${d.apellidos || ''} ${d.numeroDocumento || d.numero_documento || ''} ${d.correoInstitucional || d.correo_institucional || ''}`
                            .toLowerCase()
                            .includes(q)
                        )
                      : activos
                    const visibles = filtrados.slice(0, 40)
                    return (
                      <>
                        {sel && (
                          <div style={{
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'space-between',
                            gap: '0.5rem',
                            padding: '0.45rem 0.65rem',
                            background: 'rgba(37, 99, 235, 0.2)',
                            border: '1px solid #3b82f6',
                            borderRadius: '8px',
                            fontSize: '0.82rem',
                            color: '#bfdbfe',
                            marginBottom: '0.45rem'
                          }}>
                            <span>
                              <strong>Seleccionado:</strong> {sel.nombres} {sel.apellidos} — Doc. {sel.numeroDocumento || sel.numero_documento}
                            </span>
                            <button
                              type="button"
                              onClick={() => setCoordFormData({ ...coordFormData, docente_id: '' })}
                              style={{ background: 'none', border: 'none', color: '#bfdbfe', cursor: 'pointer', fontWeight: 700 }}
                              title="Quitar selección"
                            >
                              ✕
                            </button>
                          </div>
                        )}
                        <div style={{
                          maxHeight: '175px',
                          overflowY: 'auto',
                          border: '1px solid #374151',
                          borderRadius: '8px',
                          backgroundColor: '#111827'
                        }}>
                          {visibles.length === 0 ? (
                            <div style={{ padding: '0.7rem', fontSize: '0.82rem', color: '#9ca3af', textAlign: 'center' }}>
                              No se encontraron docentes{busquedaDocenteCoord ? ` para "${busquedaDocenteCoord}"` : ''}.
                            </div>
                          ) : (
                            <>
                              {visibles.map(d => {
                                const elegido = String(d.id) === String(coordFormData.docente_id)
                                const docNum = d.numeroDocumento || d.numero_documento || ''
                                const mail = d.correoInstitucional || d.correo_institucional || ''
                                return (
                                  <button
                                    key={d.id}
                                    type="button"
                                    onClick={() => setCoordFormData({ ...coordFormData, docente_id: String(d.id) })}
                                    style={{
                                      width: '100%',
                                      display: 'flex',
                                      justifyContent: 'space-between',
                                      alignItems: 'center',
                                      gap: '0.5rem',
                                      padding: '0.48rem 0.7rem',
                                      border: 'none',
                                      borderBottom: '1px solid #1f2937',
                                      backgroundColor: elegido ? 'rgba(59, 130, 246, 0.25)' : 'transparent',
                                      color: '#f9fafb',
                                      fontSize: '0.81rem',
                                      textAlign: 'left',
                                      cursor: 'pointer'
                                    }}
                                  >
                                    <span>
                                      <strong>{d.nombres} {d.apellidos}</strong>
                                      {mail ? <span style={{ color: '#9ca3af', marginLeft: '0.35rem' }}>({mail})</span> : null}
                                    </span>
                                    <span style={{ fontSize: '0.73rem', color: '#93c5fd', flexShrink: 0 }}>
                                      Doc. {docNum}
                                    </span>
                                  </button>
                                )
                              })}
                              {filtrados.length > 40 && (
                                <div style={{ padding: '0.4rem 0.7rem', fontSize: '0.74rem', color: '#9ca3af', textAlign: 'center', backgroundColor: '#1f2937' }}>
                                  Mostrando 40 de {filtrados.length}. Escribe nombre o documento para filtrar.
                                </div>
                              )}
                            </>
                          )}
                        </div>
                      </>
                    )
                  })()}
                </div>

                {/* Programa vinculado */}
                <div className="form-group">
                  <label style={{ color: '#e5e7eb' }}>Programa Académico *</label>
                  <select
                    required
                    value={coordFormData.code_program || ''}
                    onChange={(e) => {
                      const nextCode = e.target.value
                      const progSel = programas.find(p => p.code_program === nextCode)
                      setCoordFormData({
                        ...coordFormData,
                        code_program: nextCode,
                        correo_institucional: progSel?.correo_coordinacion || ''
                      })
                    }}
                    style={{ backgroundColor: '#111827', border: '1px solid #374151', color: '#f9fafb' }}
                  >
                    <option value="">-- Seleccione un programa --</option>
                    {programas.map(p => (
                      <option key={p.code_program} value={p.code_program}>
                        {p.name_program} ({p.code_program})
                      </option>
                    ))}
                  </select>
                </div>

                {/* Correo institucional de coordinación */}
                {(() => {
                  const progSel = programas.find(p => p.code_program === coordFormData.code_program)
                  const correoAuto = progSel?.correo_coordinacion || ''
                  return (
                    <div className="form-group">
                      <label style={{ color: '#e5e7eb' }}>Correo Institucional de Coordinación *</label>
                      <input
                        type="email"
                        required
                        readOnly={Boolean(correoAuto)}
                        placeholder="Ej. coordinacion.sistemas@correounivalle.edu.co"
                        value={correoAuto || coordFormData.correo_institucional || ''}
                        onChange={(e) => setCoordFormData({ ...coordFormData, correo_institucional: e.target.value })}
                        style={{
                          backgroundColor: correoAuto ? '#1f2937' : '#111827',
                          border: '1px solid #374151',
                          color: correoAuto ? '#93c5fd' : '#f9fafb',
                          cursor: correoAuto ? 'not-allowed' : 'text'
                        }}
                      />
                      <small style={{ color: '#9ca3af', fontSize: '0.75rem' }}>
                        {correoAuto
                          ? 'Asignado automáticamente según el programa académico.'
                          : 'Este programa aún no tiene correo configurado; ingrésalo aquí o configúralo en Programas.'}
                      </small>
                    </div>
                  )
                })()}

                {/* Activo checkbox */}
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem', marginTop: '0.4rem' }}>
                  <input
                    type="checkbox"
                    id="coord-chk-activo"
                    checked={Boolean(coordFormData.activo)}
                    onChange={(e) => setCoordFormData({ ...coordFormData, activo: e.target.checked })}
                    style={{ width: '18px', height: '18px' }}
                  />
                  <label htmlFor="coord-chk-activo" style={{ cursor: 'pointer', fontSize: '0.9rem', color: '#e5e7eb' }}>
                    Coordinador activo en el sistema
                  </label>
                </div>
              </div>

              <div className="modal-footer" style={{ borderTop: '1px solid #374151', backgroundColor: '#1f2937' }}>
                <button
                  type="button"
                  className="btn-secondary"
                  onClick={() => setIsCoordModalOpen(false)}
                  disabled={submitting}
                  style={{ backgroundColor: '#374151', border: '1px solid #4b5563', color: '#e5e7eb' }}
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  className="btn-primary"
                  disabled={submitting}
                  style={{ backgroundColor: '#475569', border: '1px solid #64748b' }}
                >
                  {submitting ? 'Guardando...' : editingCoord ? 'Guardar Cambios' : 'Registrar Coordinador'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* 9. MODAL DE CREACIÓN DE DOCENTE */}
      {isDocenteModalOpen && (
        <div className="modal-backdrop">
          <div
            className="modal-card"
            style={{
              maxWidth: '600px',
              backgroundColor: '#1f2937',
              border: '1px solid #374151',
              color: '#f9fafb',
            }}
          >
            <div className="modal-header" style={{ borderBottom: '1px solid #374151' }}>
              <h3 style={{ margin: 0, color: '#f9fafb' }}>{editingDocente ? 'Editar Docente' : 'Registrar Nuevo Docente'}</h3>
              <button
                className="btn-close"
                onClick={() => { setIsDocenteModalOpen(false); setEditingDocente(null) }}
                style={{ color: '#9ca3af', background: 'none', border: 'none', fontSize: '1.5rem', cursor: 'pointer' }}
              >
                ✕
              </button>
            </div>

            <form onSubmit={handleSaveDocente}>
              <div className="modal-body" style={{ display: 'flex', flexDirection: 'column', gap: '0.85rem' }}>
                {/* Nombres y Apellidos */}
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: '0.75rem' }}>
                  <div className="form-group">
                    <label style={{ color: '#e5e7eb' }}>Nombres *</label>
                    <input
                      type="text"
                      required
                      placeholder="Ej. Juan Carlos"
                      value={docenteFormData.nombres}
                      onChange={(e) => setDocenteFormData({ ...docenteFormData, nombres: e.target.value })}
                      style={{ backgroundColor: '#111827', border: '1px solid #374151', color: '#f9fafb' }}
                    />
                  </div>
                  <div className="form-group">
                    <label style={{ color: '#e5e7eb' }}>Apellidos *</label>
                    <input
                      type="text"
                      required
                      placeholder="Ej. Gómez Pérez"
                      value={docenteFormData.apellidos}
                      onChange={(e) => setDocenteFormData({ ...docenteFormData, apellidos: e.target.value })}
                      style={{ backgroundColor: '#111827', border: '1px solid #374151', color: '#f9fafb' }}
                    />
                  </div>
                </div>

                {/* N. Documento */}
                <div className="form-group">
                  <label style={{ color: '#e5e7eb' }}>N. Documento *</label>
                  <input
                    type="text"
                    required
                    disabled={!!editingDocente}
                    placeholder="Ej. 1118234567"
                    value={docenteFormData.numero_documento}
                    onChange={(e) => setDocenteFormData({ ...docenteFormData, numero_documento: e.target.value })}
                    style={{ backgroundColor: '#111827', border: '1px solid #374151', color: '#f9fafb' }}
                  />
                </div>

                {/* Correo institucional (@correounivalle.edu.co) */}
                <div className="form-group">
                  <label style={{ color: '#e5e7eb' }}>Correo Institucional Univalle *</label>
                  <input
                    type="email"
                    required
                    placeholder="Ej. juan.gomez@correounivalle.edu.co"
                    value={docenteFormData.correo_institucional}
                    onChange={(e) => setDocenteFormData({ ...docenteFormData, correo_institucional: e.target.value })}
                    style={{ backgroundColor: '#111827', border: '1px solid #374151', color: '#f9fafb' }}
                  />
                  <small style={{ color: '#9ca3af', fontSize: '0.75rem' }}>
                    Debe pertenecer al dominio @correounivalle.edu.co
                  </small>
                </div>

                {/* Teléfono fijo */}
                <div className="form-group">
                  <label style={{ color: '#e5e7eb' }}>Teléfono fijo (opcional)</label>
                  <input
                    type="tel"
                    inputMode="numeric"
                    maxLength={10}
                    placeholder="Ej. 6021234567"
                    value={docenteFormData.telefono}
                    onChange={(e) => setDocenteFormData({
                      ...docenteFormData,
                      telefono: e.target.value.replace(/\D/g, '').slice(0, 10)
                    })}
                    style={{ backgroundColor: '#111827', border: '1px solid #374151', color: '#f9fafb' }}
                  />
                </div>

                {/* Celular */}
                <div className="form-group">
                  <label style={{ color: '#e5e7eb' }}>Celular *</label>
                  <input
                    type="tel"
                    inputMode="numeric"
                    required
                    maxLength={10}
                    placeholder="Ej. 3129876543"
                    value={docenteFormData.celular}
                    onChange={(e) => setDocenteFormData({
                      ...docenteFormData,
                      celular: e.target.value.replace(/\D/g, '').slice(0, 10)
                    })}
                    style={{ backgroundColor: '#111827', border: '1px solid #374151', color: '#f9fafb' }}
                  />
                  <small style={{ color: '#9ca3af', fontSize: '0.75rem' }}>
                    Obligatorio. Debe tener 10 dígitos y empezar por 3, sin espacios ni +57.
                  </small>
                </div>

                {/* Dirección de vivienda */}
                <div className="form-group">
                  <label style={{ color: '#e5e7eb' }}>Dirección de vivienda (opcional)</label>
                  <input
                    type="text"
                    maxLength={150}
                    value={docenteFormData.direccion}
                    onChange={(e) => setDocenteFormData({ ...docenteFormData, direccion: e.target.value })}
                    placeholder="Ej. Calle 30 # 25-10, Palmira"
                    style={{ backgroundColor: '#111827', border: '1px solid #374151', color: '#f9fafb' }}
                  />
                </div>

                {/* Tipo de Docente y Categoría */}
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: '0.75rem' }}>
                  <div className="form-group">
                    <label style={{ color: '#e5e7eb' }}>Tipo de Docente</label>
                    <select
                      value={docenteFormData.tipo_docente}
                      onChange={(e) => setDocenteFormData({ ...docenteFormData, tipo_docente: e.target.value })}
                      style={{ backgroundColor: '#111827', border: '1px solid #374151', color: '#f9fafb' }}
                    >
                      <option value="">-- Sin especificar --</option>
                      <option value="NOMBRADO">NOMBRADO</option>
                      <option value="OCASIONAL">OCASIONAL</option>
                      <option value="HORA_CATEDRA">HORA CÁTEDRA</option>
                    </select>
                  </div>

                  <div className="form-group">
                    <label style={{ color: '#e5e7eb' }}>Categoría (Escalafón)</label>
                    <select
                      value={docenteFormData.categoria}
                      onChange={(e) => setDocenteFormData({ ...docenteFormData, categoria: e.target.value })}
                      style={{ backgroundColor: '#111827', border: '1px solid #374151', color: '#f9fafb' }}
                    >
                      <option value="">-- Sin especificar --</option>
                      <option value="AUXILIAR">AUXILIAR</option>
                      <option value="ASISTENTE">ASISTENTE</option>
                      <option value="ASOCIADO">ASOCIADO</option>
                      <option value="TITULAR">TITULAR</option>
                    </select>
                  </div>
                </div>

                {/* Escuelas / Unidades Académicas (selección múltiple) */}
                <div className="form-group">
                  <label style={{ color: '#e5e7eb' }}>
                    Escuelas / Unidades Académicas (opcional — {docenteFormData.codigos_escuelas.length} seleccionada{docenteFormData.codigos_escuelas.length === 1 ? '' : 's'})
                  </label>
                  <input
                    type="text"
                    placeholder="Buscar escuela por código o nombre (ej. 750, Sistemas, Administración)..."
                    value={escuelaSearch}
                    onChange={(e) => setEscuelaSearch(e.target.value)}
                    style={{ backgroundColor: '#111827', border: '1px solid #374151', color: '#f9fafb', marginBottom: '0.45rem' }}
                  />
                  <div
                    style={{
                      maxHeight: '150px',
                      overflowY: 'auto',
                      border: '1px solid #374151',
                      borderRadius: '8px',
                      padding: '0.4rem 0.6rem',
                      backgroundColor: '#111827',
                      display: 'flex',
                      flexDirection: 'column',
                      gap: '0.35rem',
                    }}
                  >
                    {escuelasList
                      .filter((esc) => {
                        const q = escuelaSearch.trim().toLowerCase()
                        if (!q) return true
                        return `${esc.codigo} ${esc.nombre}`.toLowerCase().includes(q)
                      })
                      .map((esc) => {
                        const checked = docenteFormData.codigos_escuelas.includes(esc.codigo)
                        return (
                          <label
                            key={esc.codigo}
                            style={{
                              display: 'flex',
                              alignItems: 'center',
                              gap: '0.5rem',
                              fontSize: '0.82rem',
                              color: checked ? '#93c5fd' : '#d1d5db',
                              cursor: 'pointer',
                            }}
                          >
                            <input
                              type="checkbox"
                              checked={checked}
                              onChange={(e) => {
                                const next = e.target.checked
                                  ? [...docenteFormData.codigos_escuelas, esc.codigo]
                                  : docenteFormData.codigos_escuelas.filter((c) => c !== esc.codigo)
                                setDocenteFormData({ ...docenteFormData, codigos_escuelas: next })
                              }}
                            />
                            <span><strong>{esc.codigo}</strong> — {esc.nombre}</span>
                          </label>
                        )
                      })}
                    {escuelasList.length === 0 && (
                      <span style={{ color: '#9ca3af', fontSize: '0.8rem' }}>No hay escuelas cargadas.</span>
                    )}
                  </div>
                </div>
              </div>

              <div className="modal-footer" style={{ borderTop: '1px solid #374151', backgroundColor: '#1f2937' }}>
                <button
                  type="button"
                  className="btn-secondary"
                  onClick={() => { setIsDocenteModalOpen(false); setEditingDocente(null) }}
                  disabled={submitting}
                  style={{ backgroundColor: '#374151', border: '1px solid #4b5563', color: '#e5e7eb' }}
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  className="btn-primary"
                  disabled={submitting}
                  style={{ backgroundColor: '#3b82f6', border: '1px solid #2563eb' }}
                >
                  {submitting ? 'Guardando...' : editingDocente ? 'Guardar Cambios' : 'Registrar Docente'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* 10. MODAL DE ELIMINACIÓN DE COORDINADOR */}
      {deletingCoord && (
        <div className="modal-backdrop">
          <div
            className="modal-card"
            style={{
              maxWidth: '440px',
              backgroundColor: '#1f2937',
              border: '1px solid #374151',
              color: '#f9fafb',
            }}
          >
            <div className="modal-header" style={{ borderBottom: '1px solid #374151' }}>
              <h3 style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', color: '#f87171', margin: 0 }}>
                <AlertTriangle size={20} /> Eliminar Coordinador
              </h3>
              <button
                className="btn-close"
                onClick={() => setDeletingCoord(null)}
                style={{ color: '#9ca3af', background: 'none', border: 'none', fontSize: '1.5rem', cursor: 'pointer' }}
              >
                ✕
              </button>
            </div>
            <div className="modal-body" style={{ padding: '1.5rem' }}>
              <p style={{ margin: 0 }}>
                ¿Estás seguro de que deseas eliminar al coordinador{' '}
                <strong>{deletingCoord.nombre_completo}</strong> (ID: {deletingCoord.identificacion})?
              </p>
            </div>
            <div className="modal-footer" style={{ borderTop: '1px solid #374151', backgroundColor: '#1f2937' }}>
              <button
                className="btn-secondary"
                onClick={() => setDeletingCoord(null)}
                disabled={submitting}
                style={{ backgroundColor: '#374151', border: '1px solid #4b5563', color: '#e5e7eb' }}
              >
                Cancelar
              </button>
              <button
                type="button"
                className="btn-danger"
                onClick={handleDeleteCoordinador}
                disabled={submitting}
                style={{ backgroundColor: '#dc2626', border: '1px solid #b91c1c' }}
              >
                {submitting ? 'Eliminando...' : 'Sí, Eliminar'}
              </button>
            </div>
          </div>
        </div>
      )}
      {/* Modal: Subir Plantilla de Docentes (CSV) con guía de formato */}
      {isCsvModalOpen && (
        <div
          className="modal-backdrop"
          style={{ backgroundColor: 'rgba(0,0,0,0.65)' }}
          onMouseDown={cerrarModalCsv}
        >
          <div
            className={`modal-card aso-excel-modal${resultadoCsv?.errores?.length > 0 || resultadoCsv?.detalles?.length > 0 ? ' aso-excel-modal-wide' : ''}`}
            role="dialog"
            aria-modal="true"
            onMouseDown={(e) => e.stopPropagation()}
          >
            <div className="modal-header">
              <div className="modal-title-with-icon">
                <FileSpreadsheet size={22} style={{ color: '#16a34a' }} />
                <div>
                  <h2 style={{ margin: 0, fontSize: '1.05rem' }}>
                    Subir Plantilla de Docentes (CSV)
                  </h2>
                  <p style={{ margin: '0.15rem 0 0', fontSize: '0.8rem', color: '#64748b', fontWeight: 400 }}>
                    Carga masiva de docentes y sincronización automática de cuentas de acceso
                  </p>
                </div>
              </div>
              <button
                type="button"
                className="modal-close-btn"
                onClick={cerrarModalCsv}
                disabled={importandoCsv || revirtiendoCsv}
                aria-label="Cerrar modal"
              >
                <X size={18} />
              </button>
            </div>

            <div className="modal-body" style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
              {!resultadoCsv && (
                <>
                  <div className="aso-excel-info-box">
                    <div style={{ fontWeight: 600, marginBottom: '0.4rem', color: '#1e3a8a', display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
                      <Info size={15} />
                      <span>Encabezados requeridos en el archivo CSV (.csv):</span>
                    </div>

                    <div style={{ fontSize: '0.74rem', fontWeight: 600, color: '#1e40af', marginBottom: '0.25rem' }}>
                      Columnas obligatorias:
                    </div>
                    <div className="aso-excel-columns-pill-list">
                      <span>nombres</span>
                      <span>apellidos</span>
                      <span>numero_documento</span>
                      <span>correo_institucional</span>
                    </div>

                    <div style={{ fontSize: '0.74rem', fontWeight: 600, color: '#1e40af', marginBottom: '0.25rem' }}>
                      Columnas opcionales:
                    </div>
                    <div className="aso-excel-columns-pill-list">
                      <span>tipo_documento</span>
                      <span>tipo_docente</span>
                      <span>categoria</span>
                      <span>telefono</span>
                      <span>celular</span>
                      <span>direccion</span>
                    </div>

                    <div style={{ fontSize: '0.74rem', fontWeight: 700, color: '#1e3a8a', marginBottom: '0.25rem' }}>
                      Notas importantes:
                    </div>
                    <ul className="aso-excel-rules-list">
                      <li>Separador admitido: coma (<code>,</code>) o punto y coma (<code>;</code>) en codificación UTF-8.</li>
                      <li>Si el docente ya existe (por <strong>documento</strong> o <strong>correo</strong>), se actualizan sus datos; si es nuevo, se crea junto con su usuario.</li>
                      <li>Valores admitidos: <code>tipo_documento</code> (<code>CC</code>, <code>CE</code>, <code>TI</code>, <code>PAS</code>), <code>tipo_docente</code> (<code>Nombrado</code>, <code>Ocasional</code>, <code>Cátedra</code>), <code>categoria</code> (<code>Auxiliar</code>, <code>Asistente</code>, <code>Asociado</code>, <code>Titular</code>).</li>
                      <li>Podrás revisar el detalle de todos los registros cargados y <strong>deshacer la carga</strong> si encuentras algún error.</li>
                    </ul>

                    <div style={{ marginTop: '0.65rem' }}>
                      <button
                        type="button"
                        className="btn-secondary"
                        onClick={descargarPlantillaCsv}
                        style={{ display: 'inline-flex', alignItems: 'center', gap: '0.4rem', fontSize: '0.78rem', padding: '0.35rem 0.7rem' }}
                      >
                        <Download size={14} />
                        <span>Descargar plantilla de ejemplo (.csv)</span>
                      </button>
                    </div>
                  </div>

                  <div className="aso-excel-dropzone">
                    <input
                      ref={csvInputRef}
                      type="file"
                      accept=".csv,text/csv"
                      style={{ display: 'none' }}
                      onChange={(e) => {
                        const f = e.target.files?.[0] || null
                        e.target.value = ''
                        setArchivoCsv(f)
                        setErrorCsv('')
                        setResultadoCsv(null)
                      }}
                    />
                    <FileSpreadsheet size={28} style={{ color: archivoCsv ? '#16a34a' : '#64748b' }} />
                    {archivoCsv ? (
                      <div style={{ textAlign: 'center' }}>
                        <div style={{ fontWeight: 600, color: '#0f172a', fontSize: '0.9rem' }}>{archivoCsv.name}</div>
                        <div style={{ fontSize: '0.78rem', color: '#64748b', marginTop: '0.15rem' }}>
                          {(archivoCsv.size / 1024).toFixed(1)} KB
                        </div>
                      </div>
                    ) : (
                      <div style={{ textAlign: 'center', color: '#475569', fontSize: '0.88rem' }}>
                        Seleccione el archivo CSV con la plantilla de docentes
                      </div>
                    )}
                    <button
                      type="button"
                      className="btn-secondary"
                      onClick={() => csvInputRef.current?.click()}
                      disabled={importandoCsv}
                    >
                      <Upload size={14} />
                      <span>{archivoCsv ? 'Cambiar archivo' : 'Seleccionar archivo CSV'}</span>
                    </button>
                  </div>
                </>
              )}

              {errorCsv && (
                <div className="aso-excel-error">
                  <AlertCircle size={16} style={{ flexShrink: 0 }} />
                  <span>{errorCsv}</span>
                </div>
              )}

              {resultadoCsv && (
                <div className="aso-excel-result">
                  <div className="aso-excel-result-header">
                    <CheckCircle2 size={18} style={{ color: '#16a34a' }} />
                    <span>
                      Importación completada (<strong>{resultadoCsv.total_procesados ?? 0}</strong> filas procesadas)
                    </span>
                  </div>
                  <div className="aso-excel-stats">
                    <div className="aso-excel-stat">
                      <span>Filas leídas</span>
                      <strong>{resultadoCsv.total_procesados ?? 0}</strong>
                    </div>
                    <div className="aso-excel-stat">
                      <span>Creados</span>
                      <strong>{resultadoCsv.creados ?? 0}</strong>
                    </div>
                    <div className="aso-excel-stat">
                      <span>Actualizados</span>
                      <strong>{resultadoCsv.actualizados ?? 0}</strong>
                    </div>
                    <div className="aso-excel-stat">
                      <span>Omitidos</span>
                      <strong>{resultadoCsv.omitidos ?? 0}</strong>
                    </div>
                  </div>

                  <div className={resultadoCsv.errores?.length > 0 ? 'aso-excel-result-split' : undefined}>
                    {resultadoCsv.errores?.length > 0 && (
                      <div className="aso-excel-warnings">
                        <strong>Observaciones ({resultadoCsv.errores.length}):</strong>
                        <ul>
                          {resultadoCsv.errores.map((errMsg, idx) => (
                            <li key={idx}>{errMsg}</li>
                          ))}
                        </ul>
                      </div>
                    )}

                    {resultadoCsv.detalles?.length > 0 && (
                      <div className="aso-excel-table-wrap">
                        <table className="aso-excel-table">
                          <thead>
                            <tr>
                              <th>Identificación</th>
                              <th>Docente</th>
                              <th>Correo institucional</th>
                              <th>Vinculación</th>
                              <th style={{ textAlign: 'center' }}>Estado</th>
                            </tr>
                          </thead>
                          <tbody>
                            {resultadoCsv.detalles.map((d, idx) => (
                              <tr key={`${d.numero_documento}-${d.fila}-${idx}`}>
                                <td>{d.numero_documento}</td>
                                <td>{d.nombre_completo}</td>
                                <td>{d.correo_institucional}</td>
                                <td>{[d.tipo_docente, d.categoria].filter(Boolean).join(' · ') || '—'}</td>
                                <td style={{ textAlign: 'center' }}>
                                  <span
                                    className={`aso-excel-grade-pill ${d.accion === 'CREADO' ? 'evaluado' : 'no-evaluado'}`}
                                    style={d.accion === 'ACTUALIZADO' ? { background: '#dbeafe', color: '#1d4ed8' } : undefined}
                                  >
                                    {d.accion === 'CREADO' ? 'Creado' : 'Actualizado'}
                                  </span>
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    )}
                  </div>
                </div>
              )}
            </div>

            <div className="modal-footer">
              {importandoCsv ? (
                <button
                  type="button"
                  className="btn-danger"
                  onClick={handleCancelarSubidaCsv}
                >
                  <X size={14} />
                  <span>Cancelar proceso</span>
                </button>
              ) : resultadoCsv ? (
                <>
                  {resultadoCsv.importacion_id && (
                    <button
                      type="button"
                      className="btn-danger"
                      onClick={handleDeshacerImportacionCsv}
                      disabled={revirtiendoCsv}
                    >
                      {revirtiendoCsv ? (
                        <>
                          <RefreshCw size={14} className="spin" />
                          <span>Revirtiendo...</span>
                        </>
                      ) : (
                        <>
                          <RotateCcw size={14} />
                          <span>Deshacer carga</span>
                        </>
                      )}
                    </button>
                  )}
                  <button
                    type="button"
                    className="btn-primary"
                    onClick={cerrarModalCsv}
                    disabled={revirtiendoCsv}
                  >
                    Cerrar
                  </button>
                </>
              ) : (
                <button
                  type="button"
                  className="btn-secondary"
                  onClick={cerrarModalCsv}
                >
                  Cancelar
                </button>
              )}
              {!resultadoCsv && (
                <button
                  type="button"
                  className="btn-primary aso-btn-subir-excel"
                  onClick={handleSubirPlantillaCsv}
                  disabled={!archivoCsv || importandoCsv}
                >
                  {importandoCsv ? (
                    <>
                      <RefreshCw size={14} className="spin" />
                      <span>Procesando CSV...</span>
                    </>
                  ) : (
                    <>
                      <Upload size={14} />
                      <span>Importar plantilla</span>
                    </>
                  )}
                </button>
              )}
            </div>
          </div>
        </div>
      )}

    </div>
  )
}