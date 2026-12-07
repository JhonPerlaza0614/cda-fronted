import React, { useState, useMemo, useRef, useEffect, useCallback } from 'react'
import {
  Plus,
  ArrowLeft,
  BookOpen,
  ChevronRight,
  ChevronLeft,
  Trash2,
  Printer,
  Sparkles,
  ArrowRightLeft,
  X,
  HelpCircle,
  Search,
  Building2,
  Layers,
  ChevronDown,
  ChevronUp,
  CheckCircle2,
  Award,
  Save,
  History,
  Archive,
  RotateCcw,
  AlertTriangle,
  Edit3,
  Eye,
  FileText,
  FileSpreadsheet,
  RefreshCw
} from 'lucide-react'
import {
  getFacultades,
  savePensumVersion,
  updatePensumVersion,
  getPensumHistory,
  getPensumVersion,
  deactivatePensum,
  reactivatePensum,
  descargarMallaExcel
} from '../../services/academicService'
import {
  getElectivasProgramadas,
  programarElectiva,
  modificarElectiva,
  quitarElectiva
} from '../../services/programacionService'
import './MallaScroll.css'
import './ElectivasProgramadas.css'

function inferTipoAsignatura(item) {
  if (item?.tipo_asignatura) return item.tipo_asignatura
  if (item?.es_complementaria) return 'Electiva complementaria'
  if (item?.is_elective) return 'Act. extracurricular'
  if (item?.es_basica) return 'Asignatura básica'
  return 'Profesional'
}

// Espacio «Electiva Profesional N» de la malla (la complementaria se trata aparte)
function esEspacioElectiva(code) {
  const c = String(code || '').toUpperCase()
  return c.startsWith('ELE-PROF-') && c !== 'ELE-PROF-COMPLEMENTARIA'
}

const ESPACIO_COMPLEMENTARIA = 'ELE-PROF-COMPLEMENTARIA'
const PREFIJO_COMPLEMENTARIA = 'ELE-COMPLEMENTARIA'
// Prefijos de escuela «todas las facultades»: sus electivas las ve cualquier programa
const ESCUELAS_COMUNES = ['990', '999']

const esCodigoComplementaria = (code) => {
  const c = String(code || '').trim().toUpperCase()
  return c === ESPACIO_COMPLEMENTARIA || c === PREFIJO_COMPLEMENTARIA || c.startsWith(`${PREFIJO_COMPLEMENTARIA}-`)
}

// Las electivas complementarias (ELE-COMPLEMENTARIA-I..VI o el heredado ELE-PROF-COMPLEMENTARIA)
// ahora se pueden programar en cualquier semestre donde exista el espacio en la malla.
function esEspacioComplementariaProgramable(item) {
  return esCodigoComplementaria(item?.code_course)
}

export default function PensumView({
  programas,
  asignaturas,
  selectedProgramCode,
  setSelectedProgramCode,
  pensumList,
  onRefresh,
  onShowToast,
  onNavigateToAsignaturas,
  onNavigateToProgramas,
  canEdit = true,
  isProgramLocked = false
}) {
  const [isAddModalOpen, setIsAddModalOpen] = useState(false)
  const [selectedSemesterForAdd, setSelectedSemesterForAdd] = useState(1)
  const [selectedCourseForAdd, setSelectedCourseForAdd] = useState('')
  const [courseSearchModal, setCourseSearchModal] = useState('')
  const [submitting, setSubmitting] = useState(false)
  const [movingCourse, setMovingCourse] = useState(null)
  const [targetSemester, setTargetSemester] = useState(1)
  const [draftPensum, setDraftPensum] = useState([])
  const [hasUnsavedChanges, setHasUnsavedChanges] = useState(false)
  const [historyOpen, setHistoryOpen] = useState(false)
  const [historyItems, setHistoryItems] = useState([])
  const [selectedHistoryVersion, setSelectedHistoryVersion] = useState(null)
  const [historyDetail, setHistoryDetail] = useState([])
  const [historyLoading, setHistoryLoading] = useState(false)

  // Vista en modo consulta de una malla inactiva desde el historial (HU-032 Criterio 1)
  const [viewingInactiveVersion, setViewingInactiveVersion] = useState(null)
  const [inactiveVersionCourses, setInactiveVersionCourses] = useState([])

  // =========================================================================
  // ESTADO DE METADATOS DE RESOLUCIÓN / EDICIÓN DE MALLA (HU-017 & HU-032)
  // Semestres y asignaturas se gestionan directamente en las columnas.
  // =========================================================================
  // editorMode: null | 'edit' (HU-032 Editar malla activa) | 'create' (HU-017 Registrar resolución)
  const [editorMode, setEditorMode] = useState(null)
  const [isResolutionFormOpen, setIsResolutionFormOpen] = useState(false)
  const [resolutionForm, setResolutionForm] = useState({
    numero_resolucion: '',
    numero_semestre: '10',
    name_program: '',
    descripcion: '',
    jornada: 'DIURNA',
    periodo_oferta: 'SEMESTRAL'
  })
  const [initialEditSnapshot, setInitialEditSnapshot] = useState(null)
  const [formErrors, setFormErrors] = useState({})
  const [bannerMessage, setBannerMessage] = useState(null)
  const [confirmDialog, setConfirmDialog] = useState(null)

  // Elective form mode & state in modal
  const [addMode, setAddMode] = useState('catalog')
  const [electiveCode, setElectiveCode] = useState('')
  const [electiveName, setElectiveName] = useState('')
  const [electiveCredits, setElectiveCredits] = useState('')

  // Estado para la barra de electivas disponibles
  const [facultadesList, setFacultadesList] = useState([])
  const [programFacultyId, setProgramFacultyId] = useState('')
  // Escuelas cuyas electivas profesionales ve el programa (vacío: se filtra por facultad)
  const [escuelasBanco, setEscuelasBanco] = useState([])
  const [electivesSearch, setElectivesSearch] = useState('')
  const [isElectivesDockExpanded, setIsElectivesDockExpanded] = useState(true)
  const [electivesTabFilter, setElectivesTabFilter] = useState('all')

  // Program search combobox & Actions dropdown
  const [programSearch, setProgramSearch] = useState('')
  const [programDropdownOpen, setProgramDropdownOpen] = useState(false)
  const [actionsMenuOpen, setActionsMenuOpen] = useState(false)
  // HU-035: descarga de la malla en Excel
  const [descargandoExcel, setDescargandoExcel] = useState(false)
  const [errorExcel, setErrorExcel] = useState(null)
  const programInputRef = useRef(null)
  const comboboxRef = useRef(null)
  const actionsMenuRef = useRef(null)

  // Arrastre de tarjetas entre semestres (solo con permiso de edición)
  const dragItemRef = useRef(null)
  const [draggingCode, setDraggingCode] = useState(null)
  const [dragOverSem, setDragOverSem] = useState(null)

  // Navegación de la malla: arrastre del fondo con el mouse
  const mallaRef = useRef(null)
  const panRef = useRef({ active: false, startX: 0, startLeft: 0 })

  const handleMallaMouseDown = (e) => {
    const skip = canEdit
      ? 'button, input, select, a, label, .pensum-course-card'
      : 'button, input, select, a, label'
    if (e.button !== 0 || e.target.closest(skip)) return
    panRef.current = { active: true, startX: e.clientX, startLeft: mallaRef.current.scrollLeft }
  }

  const handleMallaMouseMove = (e) => {
    const pan = panRef.current
    if (!pan.active) return
    const dx = e.clientX - pan.startX
    if (Math.abs(dx) > 4) {
      mallaRef.current.classList.add('is-dragging')
      mallaRef.current.scrollLeft = pan.startLeft - dx
    }
  }

  const endMallaPan = () => {
    panRef.current.active = false
    mallaRef.current?.classList.remove('is-dragging')
  }

  // Current active program
  const currentProgram = useMemo(() => {
    return programas.find(p => p.code_program === selectedProgramCode) || programas[0] || null
  }, [programas, selectedProgramCode])

  // Filtered programs for search dropdown
  const filteredProgramas = useMemo(() => {
    const q = programSearch.trim().toLowerCase()
    if (!q) return programas
    return programas.filter(p =>
      p.name_program?.toLowerCase().includes(q) ||
      p.code_program?.toLowerCase().includes(q)
    )
  }, [programas, programSearch])

  useEffect(() => {
    const handleClickOutside = (e) => {
      if (comboboxRef.current && !comboboxRef.current.contains(e.target)) {
        setProgramDropdownOpen(false)
        setProgramSearch('')
      }
      if (actionsMenuRef.current && !actionsMenuRef.current.contains(e.target)) {
        setActionsMenuOpen(false)
      }
    }
    document.addEventListener('mousedown', handleClickOutside)
    return () => document.removeEventListener('mousedown', handleClickOutside)
  }, [])

  const handleSelectProgram = (code) => {
    setSelectedProgramCode(code)
    setProgramDropdownOpen(false)
    setProgramSearch('')
    setViewingInactiveVersion(null)
    setInactiveVersionCourses([])
    setEditorMode(null)
    setIsResolutionFormOpen(false)
  }

  // Current program's active pensum entries
  const savedPensum = useMemo(() => {
    if (!currentProgram) return []
    return pensumList.filter(item => item.code_program === currentProgram.code_program && item.vigente !== false)
  }, [pensumList, currentProgram])

  // Malla activa vs inactiva (HU-032 Criterio 1)
  const isViewingInactive = viewingInactiveVersion !== null
  const isActiveMalla = !isViewingInactive && savedPensum.length > 0
  const effectiveCanEdit = canEdit && !isViewingInactive && (isActiveMalla || editorMode === 'create')

  const currentPensum = isViewingInactive
    ? inactiveVersionCourses
    : (hasUnsavedChanges ? draftPensum : savedPensum)

  // Datos actuales de la resolución activa o en consulta
  const activeMetaItem = currentPensum[0] || savedPensum[0] || null
  const activeNumeroResolucion = (editorMode && resolutionForm.numero_resolucion)
    ? resolutionForm.numero_resolucion
    : (activeMetaItem?.numero_resolucion || currentProgram?.numero_resolucion || '')
  const isMallaEditada = Boolean(activeMetaItem?.editada)
  const fechaUltimaEdicion = activeMetaItem?.fecha_edicion || null

  useEffect(() => {
    setDraftPensum(savedPensum)
    setHasUnsavedChanges(false)
    setViewingInactiveVersion(null)
    setInactiveVersionCourses([])
    setEditorMode(null)
    setIsResolutionFormOpen(false)
    setBannerMessage(null)
  }, [selectedProgramCode, pensumList])

  // Total credits in program
  const totalProgramCredits = useMemo(() => {
    return currentPensum.reduce((acc, curr) => acc + (curr.credits || 0), 0)
  }, [currentPensum])

  // Total semesters defined for this program or resolution form
  const totalSemesters = useMemo(() => {
    const formSem = editorMode ? parseInt(resolutionForm.numero_semestre, 10) : NaN
    const metaSem = parseInt(activeMetaItem?.numero_semestres, 10)
    const progSem = parseInt(currentProgram?.numero_semestre, 10) || 10
    const definedSemesters = !isNaN(formSem) && formSem >= 1
      ? formSem
      : (!isNaN(metaSem) && metaSem >= 1 ? metaSem : progSem)
    if (currentPensum.length === 0) return definedSemesters
    const highestInPensum = Math.max(...currentPensum.map(p => p.semestre || 1))
    return Math.max(definedSemesters, highestInPensum)
  }, [currentProgram, currentPensum, editorMode, resolutionForm.numero_semestre, activeMetaItem])

  // Group courses by semester up to totalSemesters (las columnas de la malla)
  const semesterMap = useMemo(() => {
    const map = {}
    for (let s = 1; s <= totalSemesters; s++) {
      map[s] = []
    }
    currentPensum.forEach(item => {
      if (!map[item.semestre]) {
        map[item.semestre] = []
      }
      map[item.semestre].push(item)
    })
    return map
  }, [currentPensum, totalSemesters])

  // Set of courses already in this pensum
  const assignedCourseCodes = useMemo(() => {
    return new Set(currentPensum.map(item => item.code_course))
  }, [currentPensum])

  // Courses available to be added
  const availableCourses = useMemo(() => {
    // Las asignaturas inactivas siguen visibles en sus mallas actuales, pero no
    // se pueden agregar a una malla nueva o editada.
    return asignaturas.filter(a => a.activo !== false && !assignedCourseCodes.has(a.code_course))
  }, [asignaturas, assignedCourseCodes])

  const filteredAvailableCourses = useMemo(() => {
    const q = String(courseSearchModal || '').trim().toLowerCase()
    if (!q) return availableCourses
    return availableCourses.filter(a =>
      String(a.code_course || '').toLowerCase().includes(q) ||
      String(a.name_course || '').toLowerCase().includes(q)
    )
  }, [availableCourses, courseSearchModal])

  // Evita congelar/crashear el navegador montando >8,000 nodos DOM a la vez en el modal
  const MAX_VISIBLE_MODAL_COURSES = 60
  const visibleAvailableCourses = useMemo(() => {
    const slice = filteredAvailableCourses.slice(0, MAX_VISIBLE_MODAL_COURSES)
    if (selectedCourseForAdd && !slice.some(c => c.code_course === selectedCourseForAdd)) {
      const sel = filteredAvailableCourses.find(c => c.code_course === selectedCourseForAdd)
      if (sel) return [sel, ...slice]
    }
    return slice
  }, [filteredAvailableCourses, selectedCourseForAdd])

  // Cargar facultades desde la BD
  useEffect(() => {
    getFacultades()
      .then(data => {
        if (data && data.length > 0) setFacultadesList(data)
      })
      .catch(err => console.warn('Error al cargar facultades:', err))
  }, [])

  // Sincronizar y detectar facultad de la carrera
  useEffect(() => {
    if (!currentProgram) {
      setProgramFacultyId(null)
      return
    }
    if (currentProgram.id_facultad_programa || currentProgram.id_facultad) {
      setProgramFacultyId(String(currentProgram.id_facultad_programa || currentProgram.id_facultad))
      return
    }
    const pName = (currentProgram.name_program || '').toLowerCase()
    if (pName.includes('software') || pName.includes('sistemas') || pName.includes('electromec') || pName.includes('ingenier')) {
      const ingFac = facultadesList.find(f => f.id === 1 || (f.nombre || '').toLowerCase().includes('ingenier'))
      setProgramFacultyId(ingFac ? String(ingFac.id) : '1')
      return
    }
    // Si coincide con alguna otra facultad registrada (ej. Ciencias Humanas, Psicología)
    const matchingFac = facultadesList.find(f =>
      f.id !== 2 && f.id !== 3 && pName.includes((f.nombre || '').toLowerCase())
    )
    if (matchingFac) {
      setProgramFacultyId(String(matchingFac.id))
      return
    }
    setProgramFacultyId(null)
  }, [currentProgram, facultadesList])

  const pensumCourseMap = useMemo(() => {
    const map = new Map()
    for (const item of currentPensum) {
      map.set(item.code_course, item)
    }
    return map
  }, [currentPensum])

  const currentFacultyObj = useMemo(() => {
    if (!programFacultyId) return null
    return facultadesList.find(f => String(f.id) === String(programFacultyId)) || null
  }, [facultadesList, programFacultyId])

  const allElectivasDisponibles = useMemo(() => {
    return asignaturas.filter(a => a.activo !== false && Boolean(
      a.is_elective ||
      a.es_complementaria ||
      a.name_course?.toLowerCase().includes('electiv') ||
      a.code_course?.toLowerCase().startsWith('ele')
    ))
  }, [asignaturas])

  const electivasComunes = useMemo(() => {
    return allElectivasDisponibles.filter(a => {
      const isComun = Boolean(
        a.es_complementaria ||
        String(a.id_facultad) === '2' ||
        a.name_course?.toLowerCase().includes('complementar')
      )
      if (!isComun) return false
      if (electivesSearch.trim()) {
        const q = electivesSearch.toLowerCase()
        return a.code_course.toLowerCase().includes(q) || a.name_course.toLowerCase().includes(q)
      }
      return true
    })
  }, [allElectivasDisponibles, electivesSearch])

  // Pertenece al banco profesional del programa: por escuela (prefijo del código) o, sin escuela, por facultad
  const delBancoProfesional = useCallback((a) => {
    if (escuelasBanco.length > 0) {
      const prefijo = String(a.code_course || '').slice(0, 3)
      return escuelasBanco.some(e => e.codigo === prefijo) || ESCUELAS_COMUNES.includes(prefijo)
    }
    return Boolean(programFacultyId) && String(a.id_facultad) === String(programFacultyId)
  }, [escuelasBanco, programFacultyId])

  const electivasEspecializadas = useMemo(() => {
    if (!programFacultyId && escuelasBanco.length === 0) return []
    return allElectivasDisponibles.filter(a => {
      const isComun = Boolean(
        a.es_complementaria ||
        String(a.id_facultad) === '2' ||
        a.name_course?.toLowerCase().includes('complementar')
      )
      if (isComun) return false
      if (!delBancoProfesional(a)) return false
      if (electivesSearch.trim()) {
        const q = electivesSearch.toLowerCase()
        return a.code_course.toLowerCase().includes(q) || a.name_course.toLowerCase().includes(q)
      }
      return true
    })
  }, [allElectivasDisponibles, programFacultyId, escuelasBanco, delBancoProfesional, electivesSearch])

  // =========================================================================
  // LÓGICA DE RESOLUCIÓN (HU-017) Y EDICIÓN DE MALLA (HU-032) CON COLUMNAS
  // =========================================================================

  const buildSnapshotString = (formState, coursesList) => {
    const normalized = {
      numero_resolucion: (formState.numero_resolucion || '').trim().toUpperCase(),
      numero_semestre: String(formState.numero_semestre ?? '').trim(),
      name_program: (formState.name_program || '').trim(),
      descripcion: (formState.descripcion || '').trim(),
      jornada: (formState.jornada || 'DIURNA').trim().toUpperCase(),
      periodo_oferta: (formState.periodo_oferta || 'SEMESTRAL').trim().toUpperCase(),
      courses: (coursesList || [])
        .map(c => `${String(c.code_course || '').trim().toUpperCase()}:${parseInt(c.semestre, 10) || 1}`)
        .sort()
    }
    return JSON.stringify(normalized)
  }

  const buildInitialResolutionForm = useCallback(() => {
    if (!currentProgram) {
      return {
        numero_resolucion: '',
        numero_semestre: '10',
        name_program: '',
        descripcion: '',
        jornada: 'DIURNA',
        periodo_oferta: 'SEMESTRAL'
      }
    }
    const firstItem = savedPensum[0] || {}
    const resInitial = firstItem.numero_resolucion || currentProgram.numero_resolucion || ''
    const semInitial = String(firstItem.numero_semestres || currentProgram.numero_semestre || 10)
    const descInitial = firstItem.descripcion || `Resolución curricular vigente de ${currentProgram.name_program}`
    const jornadaInitial = (firstItem.jornada || currentProgram.jornada || 'DIURNA').toUpperCase()
    const periodoInitial = (firstItem.periodo_oferta || currentProgram.ingreso || 'SEMESTRAL').toUpperCase()

    return {
      numero_resolucion: resInitial,
      numero_semestre: semInitial,
      name_program: currentProgram.name_program || '',
      descripcion: descInitial,
      jornada: jornadaInitial === 'NOCTURNA' ? 'NOCTURNA' : 'DIURNA',
      periodo_oferta: periodoInitial === 'ANUAL' ? 'ANUAL' : 'SEMESTRAL'
    }
  }, [currentProgram, savedPensum])

  const ensureEditSectionOpen = () => {
    if (!editorMode) {
      const mode = isActiveMalla ? 'edit' : 'create'
      const initForm = buildInitialResolutionForm()
      setResolutionForm(initForm)
      setInitialEditSnapshot(buildSnapshotString(initForm, savedPensum))
      setEditorMode(mode)
    }
    setIsResolutionFormOpen(true)
  }

  // Abrir formulario en modo "Editar" (HU-032 / HU-017)
  const handleOpenEditMalla = () => {
    if (!currentProgram || isViewingInactive) return
    const mode = isActiveMalla ? 'edit' : 'create'
    const initialForm = buildInitialResolutionForm()
    setResolutionForm(initialForm)
    setDraftPensum(savedPensum)
    setHasUnsavedChanges(false)
    setInitialEditSnapshot(buildSnapshotString(initialForm, savedPensum))
    setFormErrors({})
    setBannerMessage(null)
    setEditorMode(mode)
    setIsResolutionFormOpen(true)
  }

  // Validar los datos del encabezado de resolución (sin semestres ni asignaturas adentro)
  const validateResolutionHeader = () => {
    const errors = {}
    const numRes = (resolutionForm.numero_resolucion || '').trim()
    const numSemStr = String(resolutionForm.numero_semestre ?? '').trim()
    const progName = (resolutionForm.name_program || '').trim()
    const desc = (resolutionForm.descripcion || '').trim()

    if (!numRes) {
      errors.numero_resolucion = 'El número de resolución es obligatorio'
    } else if (numRes.length > 50 || !/^[A-Za-z0-9\s./-]+$/.test(numRes)) {
      errors.numero_resolucion = 'Formato alfanumérico (máx. 50 caracteres)'
    }

    const numSem = parseInt(numSemStr, 10)
    if (!numSemStr || !/^\d+$/.test(numSemStr) || isNaN(numSem) || numSem < 1 || numSem > 20) {
      errors.numero_semestre = 'El número de semestres debe ser numérico entre 1 y 20'
    }

    if (!progName) {
      errors.name_program = 'El nombre del programa académico es obligatorio'
    } else if (progName.length > 100 || !/^[A-Za-zÁÉÍÓÚáéíóúÑñÜü0-9\s.,()-]+$/.test(progName)) {
      errors.name_program = 'Alfanumérico (máx. 100 caracteres)'
    }

    if (!desc) {
      errors.descripcion = 'La descripción es obligatoria'
    } else if (desc.length > 100 || !/^[A-Za-zÁÉÍÓÚáéíóúÑñÜü0-9\s.,()-]+$/.test(desc)) {
      errors.descripcion = 'Máximo 100 caracteres'
    }

    if (!resolutionForm.jornada) {
      errors.jornada = 'La jornada es obligatoria'
    }
    if (!resolutionForm.periodo_oferta) {
      errors.periodo_oferta = 'El período de oferta es obligatorio'
    }

    setFormErrors(errors)
    return Object.keys(errors).length === 0
  }

  // Detectar asignaturas quitadas en las columnas (HU-032 Criterio 4)
  const getRemovedCoursesInColumns = () => {
    if (editorMode !== 'edit') return []
    const currentCodes = new Set(currentPensum.map(c => (c.code_course || '').toUpperCase()))
    const removed = []
    savedPensum.forEach(orig => {
      const origCode = (orig.code_course || '').toUpperCase()
      if (!currentCodes.has(origCode)) {
        removed.push(`${orig.name_course || origCode} (${origCode})`)
      }
    })
    return removed
  }

  // Presionar Guardar (en el formulario o en la barra superior)
  const handleAttemptSaveResolution = (e) => {
    if (e) e.preventDefault()
    setBannerMessage(null)

    const mode = editorMode || (isActiveMalla ? 'edit' : 'create')

    // Validar encabezado si el formulario de resolución está abierto o activo
    if (editorMode && !validateResolutionHeader()) {
      setBannerMessage({
        type: 'error',
        text: 'Por favor completa correctamente los datos de la resolución marcados en rojo.'
      })
      onShowToast('Revisa los campos marcados en el formulario', 'error')
      return
    }

    // Si está creando una resolución y aún no hay asignaturas en las columnas,
    // cerramos el modal dejando configurados los N semestres en las columnas para que agregue asignaturas
    if (mode === 'create' && currentPensum.length === 0) {
      setIsResolutionFormOpen(false)
      onShowToast(
        `Resolución N.° ${resolutionForm.numero_resolucion} configurada con ${resolutionForm.numero_semestre} semestres. Agrega asignaturas en las columnas y presiona "Guardar malla".`,
        'success'
      )
      return
    }

    if (currentPensum.length === 0) {
      setBannerMessage({
        type: 'error',
        text: 'Se necesita al menos un semestre con una asignatura en las columnas antes de guardar.'
      })
      onShowToast('Agrega al menos una asignatura en las columnas', 'error')
      return
    }

    // Criterio 5 (HU-032): Si no modificó nada en modo Editar, muestra "No hay cambios para guardar"
    if (mode === 'edit') {
      const currentSnap = buildSnapshotString(resolutionForm, currentPensum)
      if (!hasUnsavedChanges && currentSnap === initialEditSnapshot) {
        setBannerMessage({ type: 'info', text: 'No hay cambios para guardar' })
        onShowToast('No hay cambios para guardar', 'error')
        return
      }
    }

    const isCrossJornada = Boolean(
      currentProgram?.code_program && (
        (currentProgram.code_program.endsWith('-DIU') && resolutionForm.jornada === 'NOCTURNA') ||
        (currentProgram.code_program.endsWith('-NOC') && resolutionForm.jornada === 'DIURNA')
      )
    )
    const targetCodePreview = isCrossJornada
      ? currentProgram.code_program.replace(/-(DIU|NOC)$/i, '') + (resolutionForm.jornada === 'NOCTURNA' ? '-NOC' : '-DIU')
      : currentProgram?.code_program

    let warningText = null
    if (isCrossJornada) {
      warningText = `Se registrará la malla en la instancia ${targetCodePreview} (${resolutionForm.jornada === 'NOCTURNA' ? 'Nocturna' : 'Diurna'}), conservando intacta la malla actual de ${currentProgram.code_program}.`
    } else if (mode === 'edit') {
      const removedCourses = getRemovedCoursesInColumns()
      if (removedCourses.length > 0) {
        warningText = `Atención: Se quitó ${removedCourses.length === 1 ? 'la asignatura' : 'las asignaturas'} ${removedCourses.join(', ')} de las columnas. Si tiene asignaciones en la programación académica vigente, al aceptar esas asignaciones se eliminarán.`
      }
    } else if (mode === 'create' && savedPensum.length > 0) {
      warningText = `Ya existe una malla activa para el programa ${currentProgram.code_program}. Al confirmar, la malla anterior pasará a estado inactiva.`
    }

    setConfirmDialog({
      title: (mode === 'edit' && !isCrossJornada) ? 'Confirmar edición de malla' : 'Confirmar registro de resolución',
      message: '¿La información ingresada es correcta?',
      warningText,
      confirmLabel: 'Aceptar',
      cancelLabel: 'Cancelar',
      onConfirm: () => executeSaveResolution(isCrossJornada ? 'create' : mode)
    })
  }

  const executeSaveResolution = async (mode) => {
    setConfirmDialog(null)
    setSubmitting(true)
    setBannerMessage(null)

    const numSem = parseInt(resolutionForm.numero_semestre, 10) || totalSemesters
    const numRes = (resolutionForm.numero_resolucion || '').trim()

    const flatItems = currentPensum.map(c => ({
      code_course: (c.code_course || '').trim().toUpperCase(),
      name_course: (c.name_course || '').trim(),
      credits: parseInt(c.credits, 10) || 0,
      semestre: Math.min(numSem, Math.max(1, parseInt(c.semestre, 10) || 1)),
      horas_clase: c.horas_clase !== undefined ? parseInt(c.horas_clase, 10) : 4,
      horas_independiente: c.horas_independiente !== undefined ? parseInt(c.horas_independiente, 10) : 8,
      tipo_asignatura: inferTipoAsignatura(c)
    }))

    const payload = {
      code_program: currentProgram.code_program,
      numero_resolucion: numRes || undefined,
      numero_semestre: numSem,
      name_program: (resolutionForm.name_program || currentProgram.name_program || '').trim(),
      descripcion: (resolutionForm.descripcion || activeMetaItem?.descripcion || '').trim(),
      jornada: resolutionForm.jornada || currentProgram.jornada || 'DIURNA',
      periodo_oferta: resolutionForm.periodo_oferta || currentProgram.ingreso || 'SEMESTRAL',
      items: flatItems
    }

    try {
      let savedResult = null
      if (mode === 'edit') {
        savedResult = await updatePensumVersion(currentProgram.code_program, payload)
        onShowToast('Resolución actualizada', 'success')
      } else {
        savedResult = await savePensumVersion(currentProgram.code_program, payload)
        onShowToast('Resolución registrada exitosamente', 'success')
      }
      const resolvedProgramCode = Array.isArray(savedResult) && savedResult[0]?.code_program
        ? savedResult[0].code_program
        : currentProgram.code_program
      setHasUnsavedChanges(false)
      setEditorMode(null)
      setIsResolutionFormOpen(false)
      await onRefresh()
      if (resolvedProgramCode && resolvedProgramCode !== currentProgram.code_program) {
        setSelectedProgramCode(resolvedProgramCode)
      }
    } catch (err) {
      if (mode === 'create') {
        const msg = 'No se pudo registrar la resolución'
        setBannerMessage({ type: 'error', text: `${msg}: ${err.message || ''}`.trim() })
        onShowToast(msg, 'error')
      } else {
        const msg = err.message || 'Error al actualizar la resolución'
        setBannerMessage({ type: 'error', text: msg })
        onShowToast(msg, 'error')
      }
    } finally {
      setSubmitting(false)
    }
  }

  // Cancelar edición / creación (HU-032 Criterio 7 y HU-017 Criterio 4)
  const handleCancelResolutionForm = () => {
    const currentSnap = buildSnapshotString(resolutionForm, currentPensum)
    const hasModifiedData = hasUnsavedChanges || (initialEditSnapshot && currentSnap !== initialEditSnapshot)
    if (hasModifiedData) {
      setConfirmDialog({
        title: 'Confirmar cancelación',
        message: '¿Está seguro de que desea cancelar? Los cambios no guardados se descartarán y la malla conservará su información original.',
        warningText: null,
        confirmLabel: 'Sí, descartar cambios',
        cancelLabel: 'Seguir editando',
        onConfirm: () => {
          setConfirmDialog(null)
          setDraftPensum(savedPensum)
          setHasUnsavedChanges(false)
          setEditorMode(null)
          setIsResolutionFormOpen(false)
          setFormErrors({})
          setBannerMessage(null)
        }
      })
    } else {
      setEditorMode(null)
      setIsResolutionFormOpen(false)
      setFormErrors({})
      setBannerMessage(null)
    }
  }

  // =========================================================================
  // ELECTIVAS PROFESIONALES PROGRAMADAS (coordinador)
  // Se programan en el período vigente sobre los espacios «Electiva Profesional N»
  // de la malla. La malla no se modifica: al cambiar de período el espacio vuelve a verse vacío.
  // =========================================================================
  const [electivasProg, setElectivasProg] = useState([])
  const [pendientesObligatorias, setPendientesObligatorias] = useState([])
  const [electivasMeta, setElectivasMeta] = useState({ periodoId: null, plazoAbierto: false, puedeEditar: false })
  const [electivaModal, setElectivaModal] = useState(null)
  const [busquedaElectivaModal, setBusquedaElectivaModal] = useState('')
  const [electivaSaving, setElectivaSaving] = useState(false)

  const cargarElectivasProg = useCallback(async () => {
    const code = currentProgram?.code_program
    if (!code) {
      setElectivasProg([])
      setPendientesObligatorias([])
      setEscuelasBanco([])
      setElectivasMeta({ periodoId: null, plazoAbierto: false, puedeEditar: false })
      return
    }
    try {
      const r = await getElectivasProgramadas(code)
      setElectivasProg(r?.electivas || [])
      setPendientesObligatorias(Array.isArray(r?.pendientesObligatorias) ? r.pendientesObligatorias : [])
      setEscuelasBanco(r?.escuelasBanco || [])
      setElectivasMeta({
        periodoId: r?.periodoId ?? null,
        plazoAbierto: Boolean(r?.plazoAbierto),
        puedeEditar: Boolean(r?.puedeEditar)
      })
    } catch {
      setElectivasProg([])
      setPendientesObligatorias([])
      setEscuelasBanco([])
      setElectivasMeta({ periodoId: null, plazoAbierto: false, puedeEditar: false })
    }
  }, [currentProgram?.code_program])

  useEffect(() => {
    cargarElectivasProg()
  }, [cargarElectivasProg])

  const electivaPorEspacio = useMemo(() => {
    const mapa = new Map()
    for (const e of electivasProg) {
      const clave = String(e.codeEspacio).toUpperCase()
      const lista = mapa.get(clave) || []
      lista.push(e)
      mapa.set(clave, lista)
    }
    return mapa
  }, [electivasProg])

  const puedeProgramarElectivas = !isViewingInactive && electivasMeta.periodoId !== null && electivasMeta.puedeEditar

  // Espacios disponibles para programar:
  // - ELE-PROF-*: siempre disponibles (admiten múltiples electivas profesionales en el mismo espacio)
  // - ELE-COMPLEMENTARIA*: disponibles mientras no tengan ya una complementaria asignada
  const espaciosLibres = useMemo(() => {
    return currentPensum
      .filter(i => {
        if (esEspacioElectiva(i.code_course)) return true
        if (esEspacioComplementariaProgramable(i)) {
          return !(electivaPorEspacio.get(String(i.code_course).toUpperCase())?.length > 0)
        }
        return false
      })
      .sort((a, b) => (a.semestre - b.semestre) || String(a.code_course).localeCompare(String(b.code_course)))
  }, [currentPensum, electivaPorEspacio])

  const hayEspacioProfesionalLibre = espaciosLibres.some(i => !esCodigoComplementaria(i.code_course))
  const hayEspacioComplementariaLibre = espaciosLibres.some(i => esCodigoComplementaria(i.code_course))

  // Banco profesional: electivas del banco del programa (por escuela o, sin escuela, por facultad),
  // sin las comunes ni los espacios de la malla
  const bancoProfesional = useMemo(() => {
    return allElectivasDisponibles.filter(a => {
      const esComun = Boolean(
        a.es_complementaria ||
        String(a.id_facultad) === '2' ||
        a.name_course?.toLowerCase().includes('complementar')
      )
      return Boolean(a.is_elective) && !esComun && !esEspacioElectiva(a.code_course) &&
        a.activo !== false && delBancoProfesional(a)
    })
  }, [allElectivasDisponibles, delBancoProfesional])

  // Banco de complementarias: todas las electivas complementarias activas (sin los espacios placeholder)
  const bancoComplementaria = useMemo(
    () => allElectivasDisponibles.filter(a =>
      Boolean(a.es_complementaria) &&
      a.activo !== false &&
      !esCodigoComplementaria(a.code_course) &&
      !esEspacioElectiva(a.code_course)
    ),
    [allElectivasDisponibles]
  )

  const bancoDeEspacio = (codeEspacio) =>
    esCodigoComplementaria(codeEspacio) ? bancoComplementaria : bancoProfesional

  // Una electiva complementaria solo va en el espacio de complementaria y una profesional en los demás
  const compatibles = (codeCourse, codeEspacio) => {
    if (!codeCourse || !codeEspacio) return true
    const esComp = bancoComplementaria.some(a => a.code_course === codeCourse)
    return esComp === esCodigoComplementaria(codeEspacio)
  }

  const abrirModalElectiva = (config) => {
    setBusquedaElectivaModal('')
    setElectivaModal({ cursoId: null, codeEspacio: '', codeCourse: '', cupos: '', ...config })
  }

  const guardarElectiva = async (e) => {
    e.preventDefault()
    const m = electivaModal
    if (!m || !currentProgram) return
    const cupos = parseInt(m.cupos, 10)
    if (!Number.isInteger(cupos) || cupos <= 0) {
      onShowToast('Ingresa un número de cupos válido', 'error')
      return
    }
    if (!m.codeEspacio || !m.codeCourse) {
      onShowToast('Selecciona la electiva y el espacio de la malla', 'error')
      return
    }
    setElectivaSaving(true)
    try {
      const r = m.cursoId
        ? await modificarElectiva(m.cursoId, { codeCourse: m.codeCourse, cupos })
        : await programarElectiva({
          codeProgram: currentProgram.code_program,
          codeEspacio: m.codeEspacio,
          codeCourse: m.codeCourse,
          cupos
        })
      const base = m.cursoId ? 'Electiva actualizada' : 'Electiva programada en el período vigente'
      onShowToast(r?.alerta ? `${base}. ${r.alerta}` : base, r?.alerta ? 'info' : 'success')
      setElectivaModal(null)
      await cargarElectivasProg()
    } catch (err) {
      onShowToast(err.message || 'No se pudo guardar la electiva', 'error')
    } finally {
      setElectivaSaving(false)
    }
  }

  const quitarElectivaProg = async (el) => {
    if (!window.confirm(`¿Quitar «${el.nombreAsignatura}» de ${el.nombreEspacio}?`)) return
    try {
      await quitarElectiva(el.cursoId)
      onShowToast('Electiva quitada', 'success')
      await cargarElectivasProg()
    } catch (err) {
      onShowToast(err.message || 'No se pudo quitar la electiva', 'error')
    }
  }

  // Lo que se muestra dentro de la tarjeta de un espacio «Electiva Profesional N» o «Electiva Complementaria N»
  const renderElectivaEspacio = (item) => {
    const programable = esEspacioElectiva(item.code_course) || esEspacioComplementariaProgramable(item)
    if (!programable || isViewingInactive || electivasMeta.periodoId === null) return null
    const programadas = electivaPorEspacio.get(String(item.code_course).toUpperCase()) || []
    const esProf = esEspacioElectiva(item.code_course)

    if (programadas.length === 0) {
      if (!puedeProgramarElectivas) return null
      return (
        <button
          type="button"
          className="btn-programar-electiva print-hide"
          onClick={() => abrirModalElectiva({ codeEspacio: item.code_course })}
        >
          <Sparkles size={12} /> {esCodigoComplementaria(item.code_course) ? 'Programar complementaria' : 'Programar electiva'}
        </button>
      )
    }

    return (
      <div className="print-hide" style={{ display: 'flex', flexDirection: 'column', gap: '0.4rem' }}>
        {programadas.map((prog) => {
          const editable = puedeProgramarElectivas && !prog.idDocente
          return (
            <div key={prog.cursoId} className="electiva-programada">
              <div className="electiva-programada-titulo">
                <CheckCircle2 size={13} /> {prog.nombreAsignatura}
              </div>
              <div className="electiva-programada-meta">
                {prog.codigoCurso} · {prog.cupos} cupos · {prog.nombreDocente || 'Sin docente'}
              </div>
              {prog.sinDocentesAsociados && (
                <div className="electiva-programada-alerta">
                  <AlertTriangle size={12} />
                  <span>No hay docentes asociados a esta electiva. El administrador debe registrar la disponibilidad de un docente en su nombre.</span>
                </div>
              )}
              {editable && (
                <div className="electiva-programada-acciones">
                  <button
                    type="button"
                    className="btn-card-tool"
                    title="Modificar electiva"
                    onClick={() => abrirModalElectiva({
                      cursoId: prog.cursoId,
                      codeEspacio: item.code_course,
                      codeCourse: prog.codeCourse,
                      cupos: String(prog.cupos ?? '')
                    })}
                  >
                    <Edit3 size={13} />
                  </button>
                  <button
                    type="button"
                    className="btn-card-tool tool-danger"
                    title="Quitar electiva"
                    onClick={() => quitarElectivaProg(prog)}
                  >
                    <Trash2 size={13} />
                  </button>
                </div>
              )}
            </div>
          )
        })}
        {puedeProgramarElectivas && esProf && (
          <button
            type="button"
            className="btn-programar-electiva"
            onClick={() => abrirModalElectiva({ codeEspacio: item.code_course })}
          >
            <Plus size={12} /> Agregar otra electiva
          </button>
        )}
      </div>
    )
  }

  // Generador de nombre consecutivo para electivas
  const getConsecutiveElectiveName = useCallback(() => {
    if (!currentProgram) return 'Electiva Profesional I'
    const existingElectives = currentPensum.filter(item => {
      const name = item.name_course?.toLowerCase() || ''
      const code = item.code_course?.toLowerCase() || ''
      return name.includes('electiv') || code.startsWith('ele')
    })

    const count = existingElectives.length + 1
    const romanNumerals = ['I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X', 'XI', 'XII', 'XIII', 'XIV', 'XV']
    const roman = romanNumerals[count - 1] || `${count}`
    return `Electiva Profesional ${roman}`
  }, [currentProgram, currentPensum])

  const handleOpenAddModal = (semesterNum = 1) => {
    if (!effectiveCanEdit) return
    setSelectedSemesterForAdd(semesterNum)
    setSelectedCourseForAdd(availableCourses[0]?.code_course || '')
    setCourseSearchModal('')
    setAddMode('catalog')
    setElectiveCode('')
    setElectiveName(getConsecutiveElectiveName())
    setElectiveCredits('')
    setIsAddModalOpen(true)
  }

  const handleAddCourse = async (e) => {
    e.preventDefault()
    if (!currentProgram) return

    setSubmitting(true)
    try {
      if (addMode === 'elective') {
        onShowToast('Primero registra la electiva desde el Banco de Asignaturas; luego podrás seleccionarla en la malla.', 'info')
        setIsAddModalOpen(false)
        onNavigateToAsignaturas()
        return
      } else {
        if (!selectedCourseForAdd) {
          onShowToast('Selecciona una asignatura para agregar', 'error')
          setSubmitting(false)
          return
        }

        const course = asignaturas.find(item => item.code_course === selectedCourseForAdd)
        setDraftPensum(previous => [...previous, {
          ...course,
          code_program: currentProgram.code_program,
          semestre: selectedSemesterForAdd,
          activo: true
        }])
        setHasUnsavedChanges(true)
        ensureEditSectionOpen()
        onShowToast(`Asignatura agregada al Semestre ${selectedSemesterForAdd}`, 'success')
      }

      setIsAddModalOpen(false)
    } catch (err) {
      onShowToast(`Error: ${err.message || 'No se pudo agregar la asignatura'}`, 'error')
    } finally {
      setSubmitting(false)
    }
  }

  // Mueve una materia de semestre dentro del borrador (se guarda en el apartado de edición)
  const moveCourseTo = (item, newSem) => {
    if (!effectiveCanEdit || newSem === item.semestre) return
    setDraftPensum(previous => previous.map(course =>
      course.code_course === item.code_course ? { ...course, semestre: newSem } : course
    ))
    setHasUnsavedChanges(true)
    ensureEditSectionOpen()
    onShowToast(`Movida a Semestre ${newSem}`, 'success')
  }

  // Handle quick move semester (flechas de la tarjeta)
  const handleShiftSemester = (item, delta) => {
    if (!effectiveCanEdit) return
    const newSem = item.semestre + delta
    if (newSem < 1 || newSem > totalSemesters) {
      onShowToast(`El semestre debe estar entre 1 y ${totalSemesters}`, 'error')
      return
    }
    moveCourseTo(item, newSem)
  }

  // Descartar los cambios pendientes y volver a la malla guardada
  const handleDiscardChanges = () => {
    if (!hasUnsavedChanges) return
    if (!window.confirm('¿Descartar los cambios sin guardar de esta malla?')) return
    setDraftPensum(savedPensum)
    setHasUnsavedChanges(false)
    setEditorMode(null)
    setIsResolutionFormOpen(false)
    onShowToast('Cambios descartados', 'info')
  }

  // Drag & drop de tarjetas entre columnas
  const handleCardDragStart = (e, item) => {
    if (!effectiveCanEdit) return
    dragItemRef.current = item
    setDraggingCode(item.code_course)
    e.dataTransfer.effectAllowed = 'move'
    e.dataTransfer.setData('text/plain', item.code_course)
  }

  const handleCardDragEnd = () => {
    dragItemRef.current = null
    setDraggingCode(null)
    setDragOverSem(null)
  }

  const handleColumnDragOver = (e, semNum) => {
    if (!dragItemRef.current || !effectiveCanEdit) return
    e.preventDefault()
    e.dataTransfer.dropEffect = 'move'
    if (dragOverSem !== semNum) setDragOverSem(semNum)
  }

  const handleColumnDrop = (e, semNum) => {
    e.preventDefault()
    const item = dragItemRef.current
    handleCardDragEnd()
    if (item) moveCourseTo(item, semNum)
  }

  // Al arrastrar cerca de los bordes, la malla se desplaza sola
  const handleMallaDragOver = (e) => {
    const wrapper = mallaRef.current
    if (!wrapper || !dragItemRef.current) return
    const rect = wrapper.getBoundingClientRect()
    const edge = 90
    if (e.clientX < rect.left + edge) wrapper.scrollLeft -= 18
    else if (e.clientX > rect.right - edge) wrapper.scrollLeft += 18
  }

  const handleConfirmMoveSemester = async (e) => {
    e.preventDefault()
    if (!movingCourse || !effectiveCanEdit) return

    setSubmitting(true)
    try {
      setDraftPensum(previous => previous.map(course =>
        course.code_course === movingCourse.code_course
          ? { ...course, semestre: targetSemester }
          : course
      ))
      setHasUnsavedChanges(true)
      ensureEditSectionOpen()
      onShowToast(`Asignatura transferida al Semestre ${targetSemester}`, 'success')
      setMovingCourse(null)
    } catch (err) {
      onShowToast(`Error: ${err.message}`, 'error')
    } finally {
      setSubmitting(false)
    }
  }

  const handleRemoveCourse = async (item) => {
    if (!effectiveCanEdit) return
    if (!window.confirm(`¿Quitar "${item.name_course}" del pensum de ${currentProgram.name_program}?`)) {
      return
    }

    setDraftPensum(previous => previous.filter(course => course.code_course !== item.code_course))
    setHasUnsavedChanges(true)
    ensureEditSectionOpen()
    onShowToast('Asignatura retirada de la columna', 'success')
  }

  const handleSavePensum = () => {
    handleAttemptSaveResolution()
  }

  const handleDeactivatePensum = async () => {
    if (hasUnsavedChanges) {
      onShowToast('Guarda o descarta los cambios antes de desactivar la malla', 'error')
      return
    }
    if (!window.confirm(`¿Desactivar la malla vigente de ${currentProgram.name_program}? Podrás consultarla o reactivarla desde el historial.`)) return
    setSubmitting(true)
    try {
      await deactivatePensum(currentProgram.code_program)
      onShowToast('Malla desactivada correctamente', 'success')
      await onRefresh()
    } catch (err) {
      onShowToast(`Error al desactivar la malla: ${err.message}`, 'error')
    } finally {
      setSubmitting(false)
    }
  }

  const handleOpenHistory = async () => {
    setHistoryOpen(true)
    setHistoryLoading(true)
    try {
      const history = await getPensumHistory(currentProgram.code_program)
      setHistoryItems(history || [])
      setSelectedHistoryVersion(null)
      setHistoryDetail([])
    } catch (err) {
      onShowToast(`Error al cargar el historial: ${err.message}`, 'error')
    } finally {
      setHistoryLoading(false)
    }
  }

  const handleSelectHistory = async (version) => {
    setSelectedHistoryVersion(version)
    setHistoryLoading(true)
    try {
      setHistoryDetail(await getPensumVersion(currentProgram.code_program, version))
    } catch (err) {
      onShowToast(`Error al cargar el detalle: ${err.message}`, 'error')
    } finally {
      setHistoryLoading(false)
    }
  }
  const handleInspectInactiveInGrid = () => {
    if (selectedHistoryVersion === null) return
    setViewingInactiveVersion(selectedHistoryVersion)
    setInactiveVersionCourses(historyDetail)
    setHistoryOpen(false)
  }

  const handleReactivatePensum = async (versionToReactivate = selectedHistoryVersion) => {
    if (versionToReactivate === null) return
    const hasCurrent = savedPensum.length > 0
    const message = hasCurrent
      ? 'La malla vigente actual será desactivada. ¿Desea reactivar la versión seleccionada?'
      : '¿Desea reactivar la versión seleccionada como malla vigente?'
    if (!window.confirm(message)) return
    setSubmitting(true)
    try {
      await reactivatePensum(currentProgram.code_program, versionToReactivate)
      setHistoryOpen(false)
      setViewingInactiveVersion(null)
      setInactiveVersionCourses([])
      onShowToast('Malla reactivada correctamente', 'success')
      await onRefresh()
    } catch (err) {
      onShowToast(`Error al reactivar la malla: ${err.message}`, 'error')
    } finally {
      setSubmitting(false)
    }
  }

  const handlePrint = () => {
    window.print()
  }

  // HU-035: exporta la versión que está en pantalla (vigente o del historial).
  const handleDescargarExcel = async () => {
    if (!currentProgram || descargandoExcel) return
    setDescargandoExcel(true)
    setErrorExcel(null)
    try {
      const version = isViewingInactive ? viewingInactiveVersion : null
      const { blob, filename } = await descargarMallaExcel(currentProgram.code_program, version)
      const url = URL.createObjectURL(blob)
      const enlace = document.createElement('a')
      enlace.href = url
      enlace.download = filename || 'malla.xlsx'
      document.body.appendChild(enlace)
      enlace.click()
      enlace.remove()
      URL.revokeObjectURL(url)
    } catch (err) {
      // 403, 404 y 409 traen un mensaje propio del backend; cualquier otra falla es el criterio 3.
      const mensaje = [403, 404, 409].includes(err?.status) && err.message
        ? err.message
        : 'No se pudo generar el archivo'
      // Se guarda con el programa y la versión para no mostrarlo al cambiar de malla.
      setErrorExcel({
        mensaje,
        code_program: currentProgram.code_program,
        version: isViewingInactive ? viewingInactiveVersion : null
      })
      onShowToast(mensaje, 'error')
    } finally {
      setDescargandoExcel(false)
    }
  }

  if (programas.length === 0) {
    return (
      <div className="section-container">
        <div className="empty-state-card">
          <BookOpen size={56} className="empty-icon text-primary" />
          <h2>{isProgramLocked ? 'Sin programa asignado' : 'No hay programas registrados'}</h2>
          <p>{isProgramLocked ? 'Aún no tienes un programa o carrera asignado a tu coordinación. Comunícate con el administrador para su asignación.' : 'Para visualizar y estructurar una malla curricular, primero debes registrar al menos un programa o carrera.'}</p>
          <button className="btn-primary" onClick={onNavigateToProgramas} style={isProgramLocked ? { display: 'none' } : undefined}>
            <Plus size={16} /> Crear Primer Programa
          </button>
        </div>
      </div>
    )
  }

  const sortedSemesters = Object.keys(semesterMap).map(Number).sort((a, b) => a - b)

  return (
    <div className="pensum-container">
      {/* Program Selector & Actions Topbar */}
      <div className="pensum-header-card print-hide">
        {onNavigateToProgramas && (
          <button
            type="button"
            className="btn-secondary"
            onClick={onNavigateToProgramas}
            title="Volver al catálogo de programas"
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: '0.45rem',
              fontWeight: 600,
              padding: '0.55rem 0.95rem',
              fontSize: '0.85rem',
              flexShrink: 0
            }}
          >
            <ArrowLeft size={16} />
            <span>Volver a Programas</span>
          </button>
        )}
        <div className="program-search-wrapper">
          <label className="selector-label">
            <BookOpen size={18} className="text-primary" />
            <span>{isProgramLocked ? 'Programa Asignado:' : 'Carrera o Programa:'}</span>
          </label>
          {isProgramLocked ? (
            <div
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: '0.6rem',
                padding: '0.55rem 0.95rem',
                background: '#f8fafc',
                border: '1px solid #cbd5e1',
                borderRadius: '10px',
                fontWeight: 600,
                color: '#0f172a',
                fontSize: '0.95rem'
              }}
            >
              <span className="prog-item-code">{currentProgram?.code_program}</span>
              <span>{currentProgram?.name_program}</span>
            </div>
          ) : null}
          <div className="program-search-combobox" ref={comboboxRef} style={isProgramLocked ? { display: 'none' } : undefined}>
            <div className="program-search-input-row">
              <Search size={16} className="prog-search-icon" />
              <input
                ref={programInputRef}
                type="text"
                className="program-search-input"
                placeholder={
                  currentProgram
                    ? `${currentProgram.code_program} — ${currentProgram.name_program}`
                    : 'Buscar por nombre o código...'
                }
                value={programSearch}
                onChange={(e) => { setProgramSearch(e.target.value); setProgramDropdownOpen(true) }}
                onFocus={() => setProgramDropdownOpen(true)}
              />
              {programSearch && (
                <button
                  className="search-clear-btn"
                  onClick={() => { setProgramSearch(''); setProgramDropdownOpen(true); programInputRef.current?.focus() }}
                  title="Limpiar"
                >
                  <X size={14} />
                </button>
              )}
            </div>

            {programDropdownOpen && (
              <div className="program-search-dropdown">
                {filteredProgramas.length === 0 ? (
                  <div className="prog-dropdown-empty">
                    <span>Sin resultados para "{programSearch}"</span>
                  </div>
                ) : (
                  filteredProgramas.map((prog) => (
                    <button
                      key={prog.code_program}
                      className={`prog-dropdown-item ${prog.code_program === currentProgram?.code_program ? 'active' : ''}`}
                      onMouseDown={() => handleSelectProgram(prog.code_program)}
                    >
                      <span className="prog-item-code">{prog.code_program}</span>
                      <span className="prog-item-name">{prog.name_program}</span>
                    </button>
                  ))
                )}
              </div>
            )}
          </div>
        </div>

        <div className="pensum-header-actions" ref={actionsMenuRef} style={{ position: 'relative' }}>
          <button
            type="button"
            className="btn-primary"
            onClick={() => setActionsMenuOpen(prev => !prev)}
            disabled={submitting}
            style={{ display: 'inline-flex', alignItems: 'center', gap: '0.5rem' }}
          >
            <span>Opciones de Malla</span>
            {actionsMenuOpen ? <ChevronUp size={16} /> : <ChevronDown size={16} />}
          </button>

          {actionsMenuOpen && (
            <div
              style={{
                position: 'absolute',
                top: 'calc(100% + 8px)',
                right: 0,
                minWidth: '240px',
                background: '#ffffff',
                border: '1px solid #cbd5e1',
                borderRadius: '12px',
                boxShadow: '0 10px 25px -5px rgba(15, 23, 42, 0.14)',
                padding: '0.4rem',
                zIndex: 60,
                display: 'flex',
                flexDirection: 'column',
                gap: '0.2rem'
              }}
            >
              {/* HU-032 Criterio 1: Solo las mallas activas muestran "Editar". Las inactivas son de solo consulta. */}
              {canEdit && !isViewingInactive && (
                <button
                  type="button"
                  onClick={() => {
                    setActionsMenuOpen(false)
                    handleOpenEditMalla()
                  }}
                  disabled={submitting}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: '0.65rem',
                    width: '100%',
                    padding: '0.6rem 0.75rem',
                    background: 'transparent',
                    border: 'none',
                    borderRadius: '8px',
                    fontSize: '0.88rem',
                    fontWeight: 600,
                    color: '#0f172a',
                    cursor: 'pointer',
                    textAlign: 'left'
                  }}
                  onMouseEnter={(e) => { e.currentTarget.style.background = '#f1f5f9' }}
                  onMouseLeave={(e) => { e.currentTarget.style.background = 'transparent' }}
                >
                  <Edit3 size={16} className="text-primary" />
                  <span>Editar</span>
                </button>
              )}

              {effectiveCanEdit && (
                <button
                  type="button"
                  onClick={() => {
                    setActionsMenuOpen(false)
                    handleOpenAddModal(1)
                  }}
                  disabled={availableCourses.length === 0}
                  title={availableCourses.length === 0 ? 'No hay más asignaturas disponibles para agregar' : 'Agregar materia a este programa'}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: '0.65rem',
                    width: '100%',
                    padding: '0.6rem 0.75rem',
                    background: 'transparent',
                    border: 'none',
                    borderRadius: '8px',
                    fontSize: '0.88rem',
                    fontWeight: 600,
                    color: availableCourses.length === 0 ? '#94a3b8' : '#0f172a',
                    cursor: availableCourses.length === 0 ? 'not-allowed' : 'pointer',
                    textAlign: 'left'
                  }}
                  onMouseEnter={(e) => { if (availableCourses.length > 0) e.currentTarget.style.background = '#f1f5f9' }}
                  onMouseLeave={(e) => { e.currentTarget.style.background = 'transparent' }}
                >
                  <Plus size={16} className="text-primary" />
                  <span>Agregar Materia al Pensum</span>
                </button>
              )}

              <button
                type="button"
                onClick={() => {
                  setActionsMenuOpen(false)
                  handleOpenHistory()
                }}
                disabled={submitting}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: '0.65rem',
                  width: '100%',
                  padding: '0.6rem 0.75rem',
                  background: 'transparent',
                  border: 'none',
                  borderRadius: '8px',
                  fontSize: '0.88rem',
                  fontWeight: 600,
                  color: '#0f172a',
                  cursor: 'pointer',
                  textAlign: 'left'
                }}
                onMouseEnter={(e) => { e.currentTarget.style.background = '#f1f5f9' }}
                onMouseLeave={(e) => { e.currentTarget.style.background = 'transparent' }}
              >
                <History size={16} />
                <span>Historial</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  setActionsMenuOpen(false)
                  handlePrint()
                }}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: '0.65rem',
                  width: '100%',
                  padding: '0.6rem 0.75rem',
                  background: 'transparent',
                  border: 'none',
                  borderRadius: '8px',
                  fontSize: '0.88rem',
                  fontWeight: 600,
                  color: '#0f172a',
                  cursor: 'pointer',
                  textAlign: 'left'
                }}
                onMouseEnter={(e) => { e.currentTarget.style.background = '#f1f5f9' }}
                onMouseLeave={(e) => { e.currentTarget.style.background = 'transparent' }}
              >
                <Printer size={16} />
                <span>Imprimir / Exportar Malla</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  setActionsMenuOpen(false)
                  handleDescargarExcel()
                }}
                disabled={descargandoExcel || currentPensum.length === 0 || hasUnsavedChanges}
                title={hasUnsavedChanges
                  ? 'Guarda primero los cambios pendientes'
                  : (currentPensum.length === 0 ? 'La malla no tiene asignaturas' : 'Descargar la malla en Excel')}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: '0.65rem',
                  width: '100%',
                  padding: '0.6rem 0.75rem',
                  background: 'transparent',
                  border: 'none',
                  borderRadius: '8px',
                  fontSize: '0.88rem',
                  fontWeight: 600,
                  color: '#0f172a',
                  cursor: descargandoExcel || currentPensum.length === 0 || hasUnsavedChanges ? 'not-allowed' : 'pointer',
                  opacity: descargandoExcel || currentPensum.length === 0 || hasUnsavedChanges ? 0.55 : 1,
                  textAlign: 'left'
                }}
                onMouseEnter={(e) => { e.currentTarget.style.background = '#f1f5f9' }}
                onMouseLeave={(e) => { e.currentTarget.style.background = 'transparent' }}
              >
                {descargandoExcel ? <RefreshCw size={16} className="pc-spin" /> : <FileSpreadsheet size={16} />}
                <span>{descargandoExcel ? 'Generando Excel...' : 'Descargar Excel'}</span>
              </button>

              {canEdit && isActiveMalla && (
                <>
                  <div style={{ height: '1px', background: '#e2e8f0', margin: '0.2rem 0' }} />
                  <button
                    type="button"
                    onClick={() => {
                      setActionsMenuOpen(false)
                      handleDeactivatePensum()
                    }}
                    disabled={submitting || savedPensum.length === 0 || hasUnsavedChanges}
                    title={hasUnsavedChanges ? 'Guarda primero los cambios pendientes' : 'Desactivar malla vigente'}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: '0.65rem',
                      width: '100%',
                      padding: '0.6rem 0.75rem',
                      background: 'transparent',
                      border: 'none',
                      borderRadius: '8px',
                      fontSize: '0.88rem',
                      fontWeight: 600,
                      color: hasUnsavedChanges ? '#94a3b8' : '#dc2626',
                      cursor: hasUnsavedChanges ? 'not-allowed' : 'pointer',
                      textAlign: 'left'
                    }}
                    onMouseEnter={(e) => { if (!hasUnsavedChanges) e.currentTarget.style.background = '#fef2f2' }}
                    onMouseLeave={(e) => { e.currentTarget.style.background = 'transparent' }}
                  >
                    <Archive size={16} />
                    <span>Desactivar malla</span>
                  </button>
                </>
              )}
            </div>
          )}
        </div>
      </div>

      {/* HU-035 criterio 3: error al generar el Excel, con reintento */}
      {errorExcel
        && errorExcel.code_program === currentProgram?.code_program
        && errorExcel.version === (isViewingInactive ? viewingInactiveVersion : null) && (
          <div className="warning-banner print-hide" role="alert" style={{ justifyContent: 'space-between', flexWrap: 'wrap', gap: '0.75rem' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
              <AlertTriangle size={18} />
              <span>{errorExcel.mensaje}</span>
            </div>
            <div style={{ display: 'flex', gap: '0.5rem' }}>
              <button
                type="button"
                className="btn-primary btn-sm"
                onClick={handleDescargarExcel}
                disabled={descargandoExcel}
              >
                <RefreshCw size={14} className={descargandoExcel ? 'pc-spin' : undefined} /> Reintentar
              </button>
              <button type="button" className="btn-secondary btn-sm" onClick={() => setErrorExcel(null)}>
                Cerrar
              </button>
            </div>
          </div>
        )}

      {/* Banner de Malla Inactiva — Solo Consulta (HU-032 Criterio 1) */}
      {isViewingInactive && (
        <div className="warning-banner print-hide" style={{ justifyContent: 'space-between', flexWrap: 'wrap', gap: '0.75rem' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
            <Eye size={18} />
            <span>
              <strong>Malla Inactiva (Versión {viewingInactiveVersion}) — Modo Solo Consulta:</strong> Las mallas inactivas son únicamente de consulta y no pueden ser editadas.
            </span>
          </div>
          <div style={{ display: 'flex', gap: '0.5rem' }}>
            {canEdit && (
              <button
                type="button"
                className="btn-primary btn-sm"
                onClick={() => handleReactivatePensum(viewingInactiveVersion)}
                disabled={submitting}
              >
                <RotateCcw size={14} /> Reactivar esta versión
              </button>
            )}
            <button
              type="button"
              className="btn-secondary btn-sm"
              onClick={() => {
                setViewingInactiveVersion(null)
                setInactiveVersionCourses([])
              }}
            >
              Volver a malla activa
            </button>
          </div>
        </div>
      )}

      {/* Alerta de electivas obligatorias pendientes para el período académico vigente */}
      {!isViewingInactive && electivasMeta.periodoId !== null && pendientesObligatorias.length > 0 && (
        <div
          className="warning-banner print-hide"
          role="alert"
          style={{
            flexDirection: 'column',
            alignItems: 'stretch',
            gap: '0.65rem',
            background: '#fffbeb',
            borderColor: '#f59e0b',
            color: '#92400e'
          }}
        >
          <div style={{ display: 'flex', alignItems: 'flex-start', gap: '0.6rem' }}>
            <AlertTriangle size={20} style={{ flexShrink: 0, marginTop: '2px', color: '#d97706' }} />
            <div>
              <div style={{ fontWeight: 700, fontSize: '0.93rem' }}>
                Selección obligatoria de electivas pendiente para el período vigente ({pendientesObligatorias.length})
              </div>
              <div style={{ fontSize: '0.84rem', marginTop: '0.15rem' }}>
                Los siguientes espacios de electiva pertenecen a semestres activos de este período y deben escogerse obligatoriamente. Al iniciar un nuevo período académico, las selecciones se limpian automáticamente.
              </div>
            </div>
          </div>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.5rem', paddingLeft: '1.85rem' }}>
            {pendientesObligatorias.map((p) => (
              <div
                key={`${p.codeEspacio}-${p.semestre}`}
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '0.55rem',
                  padding: '0.35rem 0.65rem',
                  borderRadius: '8px',
                  background: '#fef3c7',
                  border: '1px solid #fcd34d',
                  fontSize: '0.82rem',
                  color: '#78350f'
                }}
              >
                <span style={{ fontWeight: 600 }}>
                  {p.nombreEspacio} · Semestre {p.semestre}
                </span>
                {puedeProgramarElectivas && (
                  <button
                    type="button"
                    className="btn-primary btn-sm"
                    style={{ padding: '0.2rem 0.55rem', fontSize: '0.76rem' }}
                    onClick={() => abrirModalElectiva({ codeEspacio: p.codeEspacio })}
                  >
                    Escoger ahora
                  </button>
                )}
              </div>
            ))}
          </div>
        </div>
      )}

      {/* =====================================================================
          FORMULARIO DE DATOS DE RESOLUCIÓN / EDICIÓN (SIN SEMESTRES ADENTRO)
          Los semestres y asignaturas se gestionan directamente en las columnas
          ===================================================================== */}
      {isResolutionFormOpen && editorMode && (
        <div className="section-container print-hide" style={{ marginBottom: '1.5rem' }}>
          <div
            style={{
              background: '#ffffff',
              border: '1px solid #cbd5e1',
              borderRadius: '14px',
              padding: '1.5rem',
              boxShadow: '0 10px 25px -5px rgba(15, 23, 42, 0.08)'
            }}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1rem', borderBottom: '1px solid #f1f5f9', paddingBottom: '0.85rem' }}>
              <div>
                <span className="banner-tag" style={{ marginBottom: '0.35rem', display: 'inline-block' }}>
                  {editorMode === 'edit' ? 'Editar Malla Activa' : 'Registrar Resolución de Programa'}
                </span>
                <h2 style={{ margin: 0, fontSize: '1.2rem', color: '#0f172a' }}>
                  {editorMode === 'edit'
                    ? `Editar resolución y malla — ${currentProgram?.code_program}`
                    : `Nueva resolución de programa — ${currentProgram?.code_program}`}
                </h2>
                <small style={{ color: '#64748b' }}>
                  Define el número de resolución y el número de semestres; las asignaturas se agregan y organizan directamente en las columnas de abajo.
                </small>
              </div>
              <button
                type="button"
                className="btn-secondary"
                onClick={handleCancelResolutionForm}
                disabled={submitting}
              >
                <X size={16} /> Cancelar
              </button>
            </div>

            {bannerMessage && (
              <div
                className={bannerMessage.type === 'error' ? 'warning-banner' : 'info-banner'}
                style={{
                  marginBottom: '1rem',
                  background: bannerMessage.type === 'error' ? '#fef2f2' : '#eff6ff',
                  borderColor: bannerMessage.type === 'error' ? '#fecaca' : '#bfdbfe',
                  color: bannerMessage.type === 'error' ? '#b91c1c' : '#1e40af'
                }}
              >
                <AlertTriangle size={18} />
                <span><strong>{bannerMessage.text}</strong></span>
              </div>
            )}

            <form onSubmit={handleAttemptSaveResolution} noValidate>
              <div
                style={{
                  display: 'grid',
                  gridTemplateColumns: 'repeat(auto-fit, minmax(210px, 1fr))',
                  gap: '1rem',
                  background: '#f8fafc',
                  padding: '1rem',
                  borderRadius: '10px',
                  border: '1px solid #cbd5e1'
                }}
              >
                {/* Número de resolución */}
                <div className="form-group" style={{ margin: 0 }}>
                  <label htmlFor="res_numero_resolucion">Número de resolución *</label>
                  <input
                    id="res_numero_resolucion"
                    type="text"
                    maxLength={50}
                    value={resolutionForm.numero_resolucion}
                    onChange={(e) => setResolutionForm(prev => ({ ...prev, numero_resolucion: e.target.value }))}
                    placeholder="Ej. RES-045-2026"
                    style={formErrors.numero_resolucion ? { borderColor: '#dc2626', background: '#fff5f5' } : {}}
                  />
                  {formErrors.numero_resolucion && (
                    <small style={{ color: '#dc2626', fontWeight: 500 }}>{formErrors.numero_resolucion}</small>
                  )}
                </div>

                {/* Número de semestres (define las columnas de la malla) */}
                <div className="form-group" style={{ margin: 0 }}>
                  <label htmlFor="res_numero_semestre">Número de semestres (columnas) *</label>
                  <input
                    id="res_numero_semestre"
                    type="number"
                    min={1}
                    max={20}
                    value={resolutionForm.numero_semestre}
                    onChange={(e) => setResolutionForm(prev => ({ ...prev, numero_semestre: e.target.value }))}
                    placeholder="Ej. 10"
                    style={formErrors.numero_semestre ? { borderColor: '#dc2626', background: '#fff5f5' } : {}}
                  />
                  {formErrors.numero_semestre && (
                    <small style={{ color: '#dc2626', fontWeight: 500 }}>{formErrors.numero_semestre}</small>
                  )}
                </div>

                {/* Nombre del programa */}
                <div className="form-group" style={{ margin: 0 }}>
                  <label htmlFor="res_name_program">Nombre del programa académico *</label>
                  <input
                    id="res_name_program"
                    type="text"
                    maxLength={100}
                    value={resolutionForm.name_program}
                    onChange={(e) => setResolutionForm(prev => ({ ...prev, name_program: e.target.value }))}
                    placeholder="Ej. Tecnología en Desarrollo de Software"
                    style={formErrors.name_program ? { borderColor: '#dc2626', background: '#fff5f5' } : {}}
                  />
                  {formErrors.name_program && (
                    <small style={{ color: '#dc2626', fontWeight: 500 }}>{formErrors.name_program}</small>
                  )}
                </div>

                {/* Descripción */}
                <div className="form-group" style={{ margin: 0 }}>
                  <label htmlFor="res_descripcion">Descripción *</label>
                  <input
                    id="res_descripcion"
                    type="text"
                    maxLength={100}
                    value={resolutionForm.descripcion}
                    onChange={(e) => setResolutionForm(prev => ({ ...prev, descripcion: e.target.value }))}
                    placeholder="Ej. Resolución curricular actualizada"
                    style={formErrors.descripcion ? { borderColor: '#dc2626', background: '#fff5f5' } : {}}
                  />
                  {formErrors.descripcion && (
                    <small style={{ color: '#dc2626', fontWeight: 500 }}>{formErrors.descripcion}</small>
                  )}
                </div>

                {/* Jornada */}
                <div className="form-group" style={{ margin: 0 }}>
                  <label htmlFor="res_jornada">Jornada *</label>
                  <select
                    id="res_jornada"
                    className="select-input"
                    value={resolutionForm.jornada}
                    onChange={(e) => setResolutionForm(prev => ({ ...prev, jornada: e.target.value }))}
                    style={formErrors.jornada ? { borderColor: '#dc2626', background: '#fff5f5' } : {}}
                  >
                    <option value="DIURNA">Diurna</option>
                    <option value="NOCTURNA">Nocturna</option>
                  </select>
                </div>

                {/* Período de oferta */}
                <div className="form-group" style={{ margin: 0 }}>
                  <label htmlFor="res_periodo">Período de oferta *</label>
                  <select
                    id="res_periodo"
                    className="select-input"
                    value={resolutionForm.periodo_oferta}
                    onChange={(e) => setResolutionForm(prev => ({ ...prev, periodo_oferta: e.target.value }))}
                    style={formErrors.periodo_oferta ? { borderColor: '#dc2626', background: '#fff5f5' } : {}}
                  >
                    <option value="SEMESTRAL">Semestral</option>
                    <option value="ANUAL">Anual</option>
                  </select>
                </div>
              </div>

              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.75rem', marginTop: '1rem' }}>
                <button
                  type="button"
                  className="btn-secondary"
                  onClick={handleCancelResolutionForm}
                  disabled={submitting}
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  className="btn-primary"
                  disabled={submitting}
                >
                  <Save size={16} />
                  <span>
                    {submitting
                      ? 'Guardando...'
                      : editorMode === 'edit'
                        ? 'Guardar cambios de resolución'
                        : 'Guardar resolución'}
                  </span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Cuadro de diálogo de confirmación */}
      {confirmDialog && (
        <div className="modal-backdrop">
          <div className="modal-card" style={{ maxWidth: '480px' }}>
            <div className="modal-header">
              <h2>{confirmDialog.title}</h2>
              <button className="modal-close-btn" onClick={() => setConfirmDialog(null)}>
                <X size={20} />
              </button>
            </div>
            <div className="modal-body">
              <p style={{ fontSize: '1rem', fontWeight: 600, color: '#0f172a', marginBottom: '0.75rem' }}>
                {confirmDialog.message}
              </p>
              {confirmDialog.warningText && (
                <div
                  className="warning-banner"
                  style={{
                    marginTop: '0.5rem',
                    background: '#fffbeb',
                    borderColor: '#fde68a',
                    color: '#92400e'
                  }}
                >
                  <AlertTriangle size={18} />
                  <span>{confirmDialog.warningText}</span>
                </div>
              )}
            </div>
            <div className="modal-footer">
              <button
                type="button"
                className="btn-secondary"
                onClick={() => setConfirmDialog(null)}
                disabled={submitting}
              >
                {confirmDialog.cancelLabel || 'Cancelar'}
              </button>
              <button
                type="button"
                className="btn-primary"
                onClick={confirmDialog.onConfirm}
                disabled={submitting}
              >
                {confirmDialog.confirmLabel || 'Aceptar'}
              </button>
            </div>
          </div>
        </div>
      )}

      {hasUnsavedChanges && (
        <div className="warning-banner print-hide">
          <AlertTriangle size={18} />
          <span>Hay cambios sin guardar en las columnas de esta malla curricular.</span>
        </div>
      )}

      {!canEdit && (
        <div className="info-banner print-hide">
          <BookOpen size={18} />
          <span>Modo consulta: puedes visualizar la malla vigente y consultar su historial, pero no modificarla. Solo puedes programar las electivas profesionales en sus espacios.</span>
        </div>
      )}

      {/* Program Overview Banner */}
      {currentProgram && (
        <div className="program-overview-banner">
          <div className="program-main-info">
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap' }}>
              <div className="banner-tag">
                {isViewingInactive
                  ? `Malla Curricular Inactiva · Versión ${viewingInactiveVersion} (Solo Consulta)`
                  : isActiveMalla
                    ? 'Malla Curricular Oficial (Activa)'
                    : 'Sin Malla Activa (Solo Consulta)'}
              </div>
              {isMallaEditada && (
                <span
                  className="code-chip"
                  style={{
                    background: '#fef3c7',
                    color: '#92400e',
                    border: '1px solid #fcd34d',
                    fontSize: '0.75rem'
                  }}
                  title={fechaUltimaEdicion ? `Última edición: ${new Date(fechaUltimaEdicion).toLocaleString()}` : 'Esta malla ha sido editada'}
                >
                  Editada {fechaUltimaEdicion ? `(${new Date(fechaUltimaEdicion).toLocaleDateString()})` : ''}
                </span>
              )}
            </div>
            <h1 className="program-banner-title">{currentProgram.name_program}</h1>
            <div className="program-tags-row">
              <span className="code-chip">Código: <strong>{currentProgram.code_program}</strong></span>
              {activeNumeroResolucion && (
                <span className="code-chip">
                  <FileText size={13} style={{ marginRight: '4px', verticalAlign: 'text-bottom' }} />
                  Resolución: <strong>{activeNumeroResolucion}</strong>
                </span>
              )}
              <span className="group-chip">Jornada: <strong>{currentProgram.jornada || 'DIURNA'}</strong></span>
              <span className="group-chip">Oferta: <strong>{currentProgram.ingreso || 'SEMESTRAL'}</strong></span>
              <span className="group-chip">Duración: <strong>{totalSemesters} Semestres</strong></span>
            </div>
          </div>

          <div className="program-stats-row">
            <div className="stat-box">
              <span className="stat-number">{currentPensum.length}</span>
              <span className="stat-label">Materias en Pensum</span>
            </div>
            <div className="stat-box">
              <span className="stat-number">{totalProgramCredits}</span>
              <span className="stat-label">Créditos Totales</span>
            </div>
            <div className="stat-box">
              <span className="stat-number">{sortedSemesters.length}</span>
              <span className="stat-label">Semestres Activos</span>
            </div>
          </div>
        </div>
      )}

      {/* Notice if no available courses */}
      {availableCourses.length === 0 && asignaturas.length > 0 && effectiveCanEdit && (
        <div className="info-banner print-hide">
          <Sparkles size={18} className="text-amber" />
          <span>
            Todas las asignaturas registradas ({asignaturas.length}) ya están asignadas en este pensum.
          </span>
          <button className="btn-link" onClick={onNavigateToAsignaturas}>
            Crear nuevas asignaturas en el Banco
          </button>
        </div>
      )}

      {asignaturas.length === 0 && (
        <div className="warning-banner print-hide">
          <HelpCircle size={18} />
          <span>El banco de asignaturas está vacío. Agrega materias al catálogo para incluirlas en las columnas del pensum.</span>
          {canEdit && (
            <button className="btn-secondary btn-sm" onClick={onNavigateToAsignaturas}>
              Ir a Asignaturas
            </button>
          )}
        </div>
      )}

      {currentPensum.length === 0 && !isViewingInactive && (
        <div className="info-banner print-hide">
          <Archive size={18} />
          <span>
            Este programa no tiene una malla activa. Usa la opción "Editar" en el menú desplegable y agrega las asignaturas en las columnas de cada semestre.
          </span>
          <button className="btn-link" onClick={handleOpenHistory}>Ver historial</button>
        </div>
      )}

      {/* Malla Curricular Grid (Semesters Columns) */}
      {/* Aviso de cambios sin guardar */}
      {canEdit && hasUnsavedChanges && (
        <div className="malla-unsaved-banner print-hide" style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          background: '#fffbeb',
          border: '1px solid #fde68a',
          borderRadius: '10px',
          padding: '0.65rem 1.25rem',
          marginBottom: '1rem',
          boxShadow: '0 2px 8px rgba(245, 158, 11, 0.08)'
        }}>
          <span style={{ fontSize: '0.88rem', fontWeight: 600, color: '#92400e', display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
            ⚠️ Tienes cambios pendientes sin guardar en esta malla
          </span>
          <div style={{ display: 'flex', gap: '0.6rem' }}>
            <button type="button" className="btn-secondary btn-sm" onClick={handleDiscardChanges} disabled={submitting}>
              Descartar
            </button>
            <button type="button" className="btn-primary btn-sm" onClick={handleSavePensum} disabled={submitting}>
              <Save size={14} /> {submitting ? 'Guardando...' : 'Guardar malla'}
            </button>
          </div>
        </div>
      )}
      <div
        className="malla-grid-wrapper"
        ref={mallaRef}
        onMouseDown={handleMallaMouseDown}
        onMouseMove={handleMallaMouseMove}
        onMouseUp={endMallaPan}
        onMouseLeave={endMallaPan}
        onDragOver={handleMallaDragOver}
      >
        <div className="malla-grid">
          {sortedSemesters.map((semNum) => {
            const coursesInSem = semesterMap[semNum] || []
            const semCredits = coursesInSem.reduce((sum, c) => sum + (c.credits || 0), 0)
            return (
              <div
                key={semNum}
                className={`semester-column ${dragOverSem === semNum ? 'drop-target' : ''}`}
                data-sem={semNum}
                onDragOver={effectiveCanEdit ? (e) => handleColumnDragOver(e, semNum) : undefined}
                onDrop={effectiveCanEdit ? (e) => handleColumnDrop(e, semNum) : undefined}
              >
                <div className="semester-column-header">
                  <div className="semester-title">
                    <span className="semester-badge">Semestre {semNum}</span>
                    <div className="semester-sub-badges">
                      <span className="semester-count-badge">
                        {coursesInSem.length} {coursesInSem.length === 1 ? 'materia' : 'materias'}
                      </span>
                      <span className="semester-credits-badge">
                        • {semCredits} {semCredits === 1 ? 'crédito' : 'créditos'}
                      </span>
                    </div>
                  </div>
                  {effectiveCanEdit && (
                    <button
                      className="btn-quick-add print-hide"
                      onClick={() => handleOpenAddModal(semNum)}
                      title={`Agregar materia al semestre ${semNum}`}
                    >
                      <Plus size={14} />
                    </button>
                  )}
                </div>

                <div className="semester-courses-list">
                  {coursesInSem.length === 0 ? (
                    <div className="semester-empty-placeholder">
                      <span>Semestre sin materias</span>
                      {effectiveCanEdit && (
                        <button
                          className="btn-add-ghost print-hide"
                          onClick={() => handleOpenAddModal(semNum)}
                        >
                          + Asignar materia
                        </button>
                      )}
                    </div>
                  ) : (
                    coursesInSem.map((item) => {
                      const isElective =
                        item.name_course?.toLowerCase().includes('electiv') ||
                        item.code_course?.toLowerCase().startsWith('ele')
                      return (
                        <div
                          key={item.code_course}
                          className={`pensum-course-card ${draggingCode === item.code_course ? 'is-dragging-card' : ''}`}
                          draggable={effectiveCanEdit}
                          onDragStart={effectiveCanEdit ? (e) => handleCardDragStart(e, item) : undefined}
                          onDragEnd={effectiveCanEdit ? handleCardDragEnd : undefined}
                        >
                          <div className="pensum-course-card-top">
                            <div className="pensum-card-badge-row">
                              <span className="course-code-pill">{item.code_course}</span>
                              {isElective && (
                                <span className="pensum-elective-pill" title="Asignatura Electiva">
                                  <Sparkles size={10} /> Electiva
                                </span>
                              )}
                              <span className="pensum-credit-pill" title={`${item.credits ?? 0} créditos académicos`}>
                                {item.credits ?? 0} {item.credits === 1 ? 'créd' : 'créds'}
                              </span>
                            </div>
                            {effectiveCanEdit && (
                              <div className="pensum-card-tools print-hide">
                                <button
                                  className="btn-card-tool"
                                  disabled={semNum <= 1}
                                  onClick={() => handleShiftSemester(item, -1)}
                                  title="Mover a semestre anterior"
                                >
                                  <ChevronLeft size={14} />
                                </button>
                                <button
                                  className="btn-card-tool"
                                  disabled={semNum >= totalSemesters}
                                  onClick={() => handleShiftSemester(item, 1)}
                                  title="Mover a semestre siguiente"
                                >
                                  <ChevronRight size={14} />
                                </button>
                                <button
                                  className="btn-card-tool"
                                  onClick={() => {
                                    setMovingCourse(item)
                                    setTargetSemester(item.semestre)
                                  }}
                                  title="Cambiar de semestre"
                                >
                                  <ArrowRightLeft size={13} />
                                </button>
                                <button
                                  className="btn-card-tool tool-danger"
                                  onClick={() => handleRemoveCourse(item)}
                                  title="Quitar del pensum"
                                >
                                  <Trash2 size={13} />
                                </button>
                              </div>
                            )}
                          </div>

                          <h4 className="pensum-course-name">{item.name_course}</h4>
                          {renderElectivaEspacio(item)}
                        </div>
                      )
                    })
                  )}
                </div>
              </div>
            )
          })}
        </div>
      </div>

      {/* =====================================================================
          BARRA / PANEL DE ELECTIVAS DISPONIBLES DEBAJO DEL PENSUM
          ===================================================================== */}
      <div className="electives-dock-section print-hide">
        <div className="electives-dock-header">
          <div className="electives-dock-title-group">
            <div className="dock-icon-wrapper">
              <Sparkles size={20} className="text-purple" />
            </div>
            <div>
              <div className="electives-dock-heading-row">
                <h3 className="electives-dock-title">
                  Banco de Electivas Disponibles para la Carrera
                </h3>
                <span className="dock-badge-total">
                  {electivasEspecializadas.length + electivasComunes.length} disponibles
                </span>
              </div>
              <p className="electives-dock-desc">
                {currentFacultyObj
                  ? <>Electivas profesionales de la facultad <strong>{currentFacultyObj.nombre || currentFacultyObj.Nombre}</strong> y electivas complementarias institucionales.</>
                  : <>Electivas profesionales de la propia carrera y electivas complementarias institucionales.</>
                }
              </p>
            </div>
          </div>

          <div className="electives-dock-controls">
            {currentFacultyObj && (
              <div className="dock-faculty-tag" title="Facultad a la que pertenece esta carrera">
                <Building2 size={14} />
                <span>Facultad: <strong>{currentFacultyObj.nombre || currentFacultyObj.Nombre}</strong></span>
              </div>
            )}

            <div className="dock-search-box">
              <Search size={14} className="dock-search-icon" />
              <input
                type="text"
                placeholder="Buscar electiva..."
                value={electivesSearch}
                onChange={(e) => setElectivesSearch(e.target.value)}
              />
              {electivesSearch && (
                <button className="dock-search-clear" onClick={() => setElectivesSearch('')}>×</button>
              )}
            </div>

            <div className="dock-tabs-group">
              <button
                type="button"
                className={`dock-tab-btn ${electivesTabFilter === 'all' ? 'active' : ''}`}
                onClick={() => setElectivesTabFilter('all')}
              >
                Todas ({electivasEspecializadas.length + electivasComunes.length})
              </button>
              <button
                type="button"
                className={`dock-tab-btn ${electivesTabFilter === 'especializadas' ? 'active' : ''}`}
                onClick={() => setElectivesTabFilter('especializadas')}
              >
                Profesionales ({electivasEspecializadas.length})
              </button>
              <button
                type="button"
                className={`dock-tab-btn ${electivesTabFilter === 'comunes' ? 'active' : ''}`}
                onClick={() => setElectivesTabFilter('comunes')}
              >
                Complementarias ({electivasComunes.length})
              </button>
            </div>

            <button
              type="button"
              className="btn-dock-toggle"
              onClick={() => setIsElectivesDockExpanded(!isElectivesDockExpanded)}
              title={isElectivesDockExpanded ? 'Minimizar barra' : 'Expandir barra'}
            >
              {isElectivesDockExpanded ? <ChevronUp size={18} /> : <ChevronDown size={18} />}
            </button>
          </div>
        </div>

        {isElectivesDockExpanded && (
          <div className="electives-dock-body">
            <div className="electives-split-grid">
              {(electivesTabFilter === 'all' || electivesTabFilter === 'especializadas') && (
                <div className="electives-dock-column column-especializadas">
                  <div className="dock-column-header">
                    <div className="dock-column-header-title">
                      <span className="dock-pill-tag tag-especializada">
                        <Layers size={13} /> Profesionales
                      </span>
                      <h4>
                        {escuelasBanco.length > 0
                          ? escuelasBanco.map(e => e.nombre).join(' · ')
                          : (currentFacultyObj ? `Facultad de ${currentFacultyObj.nombre || currentFacultyObj.Nombre}` : 'Profesionales de la Carrera')}
                      </h4>
                    </div>
                    <span className="dock-count-badge">{electivasEspecializadas.length} materias</span>
                  </div>

                  <div className="dock-cards-scroll">
                    {electivasEspecializadas.length === 0 ? (
                      <div className="dock-empty-state">
                        <p>{escuelasBanco.length > 0
                          ? 'No hay electivas profesionales registradas para la escuela de esta carrera.'
                          : 'No hay electivas profesionales registradas para la facultad de esta carrera.'}</p>
                        {canEdit && (
                          <button className="btn-link" onClick={onNavigateToAsignaturas}>
                            + Crear electiva profesional en Asignaturas
                          </button>
                        )}
                      </div>
                    ) : (
                      electivasEspecializadas.map(el => {
                        const inPensum = pensumCourseMap.get(el.code_course)
                        return (
                          <div key={el.code_course} className="dock-elective-card card-especializada">
                            <div className="dock-card-top">
                              <span className="dock-course-code">{el.code_course}</span>
                              <span className="dock-credits-badge">
                                <Award size={11} /> {el.credits ?? 0} {el.credits === 1 ? 'créd' : 'créds'}
                              </span>
                            </div>
                            <h5 className="dock-course-name">{el.name_course}</h5>
                            <div className="dock-card-actions">
                              {inPensum ? (
                                <span className="dock-assigned-badge">
                                  <CheckCircle2 size={13} /> En Semestre {inPensum.semestre}
                                </span>
                              ) : (
                                <span className="dock-available-badge">Disponible</span>
                              )}
                              {puedeProgramarElectivas && hayEspacioProfesionalLibre &&
                                !electivasProg.some(p => p.codeCourse === el.code_course) && (
                                  <button
                                    type="button"
                                    className="btn-programar-electiva"
                                    onClick={() => abrirModalElectiva({ codeCourse: el.code_course })}
                                  >
                                    Programar
                                  </button>
                                )}
                            </div>
                          </div>
                        )
                      })
                    )}
                  </div>
                </div>
              )}

              {(electivesTabFilter === 'all' || electivesTabFilter === 'comunes') && (
                <div className="electives-dock-column column-comunes">
                  <div className="dock-column-header">
                    <div className="dock-column-header-title">
                      <span className="dock-pill-tag tag-comun">
                        <Sparkles size={13} /> Complementarias
                      </span>
                      <h4>Transversales Institucionales</h4>
                    </div>
                    <span className="dock-count-badge">{electivasComunes.length} materias</span>
                  </div>

                  <div className="dock-cards-scroll">
                    {electivasComunes.length === 0 ? (
                      <div className="dock-empty-state">
                        <p>No hay electivas complementarias registradas.</p>
                        <button className="btn-link" onClick={onNavigateToAsignaturas}>
                          + Crear electiva complementaria en Asignaturas
                        </button>
                      </div>
                    ) : (
                      electivasComunes.map(el => {
                        const inPensum = pensumCourseMap.get(el.code_course)
                        return (
                          <div key={el.code_course} className="dock-elective-card card-comun">
                            <div className="dock-card-top">
                              <span className="dock-course-code">{el.code_course}</span>
                              <span className="dock-credits-badge">
                                <Award size={11} /> {el.credits ?? 0} {el.credits === 1 ? 'créd' : 'créds'}
                              </span>
                            </div>
                            <h5 className="dock-course-name">{el.name_course}</h5>
                            <div className="dock-card-actions">
                              {inPensum ? (
                                <span className="dock-assigned-badge">
                                  <CheckCircle2 size={13} /> En Semestre {inPensum.semestre}
                                </span>
                              ) : (
                                <span className="dock-available-badge">Disponible</span>
                              )}
                              {puedeProgramarElectivas && hayEspacioComplementariaLibre && el.es_complementaria &&
                                !electivasProg.some(p => p.codeCourse === el.code_course) && (
                                  <button
                                    type="button"
                                    className="btn-programar-electiva"
                                    onClick={() => abrirModalElectiva({ codeCourse: el.code_course })}
                                  >
                                    Programar
                                  </button>
                                )}
                            </div>
                          </div>
                        )
                      })
                    )}
                  </div>
                </div>
              )}
            </div>
          </div>
        )}
      </div>

      {/* Modal: Historial de mallas inactivas (Solo consulta + Reactivar + Registro de edición) */}
      {historyOpen && (
        <div className="modal-backdrop">
          <div className="modal-card" style={{ maxWidth: '760px' }}>
            <div className="modal-header">
              <h2>Historial de mallas (Inactivas — Solo consulta)</h2>
              <button className="modal-close-btn" onClick={() => setHistoryOpen(false)}>
                <X size={20} />
              </button>
            </div>
            <div className="modal-body">
              {historyLoading ? (
                <p>Cargando historial...</p>
              ) : historyItems.length === 0 ? (
                <div className="empty-picker-notice">
                  <p>No hay mallas históricas para este programa.</p>
                </div>
              ) : (
                <div style={{ display: 'grid', gridTemplateColumns: 'minmax(210px, 0.9fr) 1.5fr', gap: '1rem' }}>
                  <div className="course-picker-list">
                    {historyItems.map(item => (
                      <button
                        key={item.version}
                        type="button"
                        className={`course-picker-item ${selectedHistoryVersion === item.version ? 'selected' : ''}`}
                        onClick={() => handleSelectHistory(item.version)}
                        style={{ textAlign: 'left', border: 0 }}
                      >
                        <div className="picker-item-details">
                          <strong>
                            Versión {item.version} {item.numero_resolucion ? `· Res. ${item.numero_resolucion}` : ''}
                          </strong>
                          <small>
                            Desactivada: {item.fechaDesactivacion
                              ? new Date(item.fechaDesactivacion).toLocaleString()
                              : 'Sin fecha'}
                          </small>
                          <small>
                            {item.totalAsignaturas} asignaturas
                            {item.editada
                              ? ` · Editada (${item.fecha_edicion ? new Date(item.fecha_edicion).toLocaleDateString() : 'Sí'})`
                              : ' · Sin ediciones'}
                          </small>
                        </div>
                      </button>
                    ))}
                  </div>
                  <div>
                    {selectedHistoryVersion === null ? (
                      <div className="empty-picker-notice">
                        <p>Selecciona una versión para consultar sus asignaturas.</p>
                      </div>
                    ) : (
                      <>
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.5rem', flexWrap: 'wrap', gap: '0.4rem' }}>
                          <h3 style={{ margin: 0 }}>
                            Detalle de la versión {selectedHistoryVersion}
                            {historyDetail[0]?.numero_resolucion ? ` (Resolución ${historyDetail[0].numero_resolucion})` : ''}
                          </h3>
                          <span className="code-chip">Solo consulta</span>
                        </div>
                        <div className="course-picker-list">
                          {historyDetail.map(item => (
                            <div key={item.code_course} className="course-picker-item">
                              <div className="picker-item-details">
                                <strong>{item.name_course}</strong>
                                <small>
                                  {item.code_course} · Semestre {item.semestre} · {item.credits ?? 0} créditos
                                </small>
                              </div>
                            </div>
                          ))}
                        </div>
                        <div style={{ display: 'flex', gap: '0.6rem', marginTop: '1rem' }}>
                          <button
                            type="button"
                            className="btn-secondary"
                            onClick={handleInspectInactiveInGrid}
                          >
                            <Eye size={16} />
                            Ver en columnas (Solo consulta)
                          </button>
                          {canEdit && (
                            <button
                              type="button"
                              className="btn-primary"
                              onClick={() => handleReactivatePensum(selectedHistoryVersion)}
                              disabled={submitting}
                            >
                              <RotateCcw size={16} />
                              {submitting ? 'Reactivando...' : 'Reactivar malla'}
                            </button>
                          )}
                        </div>
                      </>
                    )}
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Modal: Agregar Asignatura a la columna del Semestre */}
      {isAddModalOpen && (
        <div className="modal-backdrop">
          <div className="modal-card">
            <div className="modal-header">
              <h2>Agregar Materia a {currentProgram?.code_program}</h2>
              <button className="modal-close-btn" onClick={() => setIsAddModalOpen(false)}>
                <X size={20} />
              </button>
            </div>

            <form onSubmit={handleAddCourse}>
              <div className="modal-body">
                <div className="form-group">
                  <label>Semestre Destino</label>
                  <select
                    value={selectedSemesterForAdd}
                    onChange={(e) => setSelectedSemesterForAdd(parseInt(e.target.value, 10))}
                    className="select-input"
                  >
                    {Array.from({ length: totalSemesters }, (_, i) => i + 1).map(num => (
                      <option key={num} value={num}>Semestre {num}</option>
                    ))}
                  </select>
                </div>

                <div className="add-mode-tabs">
                  <button
                    type="button"
                    className={`add-mode-tab ${addMode === 'catalog' ? 'active' : ''}`}
                    onClick={() => setAddMode('catalog')}
                  >
                    <BookOpen size={16} />
                    <span>Del Catálogo</span>
                  </button>


                </div>

                {addMode === 'catalog' ? (
                  <>
                    <div className="form-group">
                      <label>Seleccionar Asignatura del Catálogo</label>
                      <input
                        type="text"
                        placeholder="Filtrar por código o nombre..."
                        value={courseSearchModal}
                        onChange={(e) => setCourseSearchModal(e.target.value)}
                        className="search-input-modal"
                      />
                    </div>

                    <div className="course-picker-list">
                      {filteredAvailableCourses.length === 0 ? (
                        <div className="empty-picker-notice">
                          <p>No hay asignaturas disponibles que coincidan con la búsqueda.</p>
                          <button
                            type="button"
                            className="btn-link"
                            onClick={() => {
                              setIsAddModalOpen(false)
                              onNavigateToAsignaturas()
                            }}
                          >
                            Crear una nueva asignatura en el Banco
                          </button>
                        </div>
                      ) : (
                        <>
                          {visibleAvailableCourses.map((c) => (
                            <label
                              key={c.code_course}
                              className={`course-picker-item ${selectedCourseForAdd === c.code_course ? 'selected' : ''}`}
                            >
                              <input
                                type="radio"
                                name="coursePicker"
                                value={c.code_course}
                                checked={selectedCourseForAdd === c.code_course}
                                onChange={() => setSelectedCourseForAdd(c.code_course)}
                              />
                              <div className="picker-item-details">
                                <div className="picker-item-info">
                                  <span className="picker-code">{c.code_course}</span>
                                  <span className="picker-name">{c.name_course}</span>
                                </div>
                                <span className="picker-credits-tag">
                                  {c.credits && c.credits > 0 ? `${c.credits} ${c.credits === 1 ? 'crédito' : 'créditos'}` : '? créditos'}
                                </span>
                              </div>
                            </label>
                          ))}
                          {filteredAvailableCourses.length > visibleAvailableCourses.length && (
                            <div style={{ padding: '0.5rem 0.75rem', fontSize: '0.78rem', color: '#64748b', textAlign: 'center', background: '#f8fafc', borderTop: '1px solid #e2e8f0' }}>
                              Mostrando {visibleAvailableCourses.length} de {filteredAvailableCourses.length} asignaturas. Escribe el código o nombre arriba para filtrar.
                            </div>
                          )}
                        </>
                      )}
                    </div>
                  </>
                ) : (
                  <div className="elective-form-card">
                    <div className="elective-info-banner">
                      <Sparkles size={18} className="text-purple" />
                      <div>
                        <strong>Campos para Asignatura Electiva</strong>
                        <p>Nombre consecutivo ("Electiva Profesional I, II..."), código especial "ELE-PROF-I, II..." y créditos de 1 dígito.</p>
                      </div>
                    </div>

                    <div className="form-group">
                      <label htmlFor="modal_elective_code">Código de la Electiva</label>
                      <input
                        id="modal_elective_code"
                        type="text"
                        placeholder="Vacío (se asignará ELE-PROF-I, II... automáticamente)"
                        value={electiveCode}
                        onChange={(e) => setElectiveCode(e.target.value)}
                      />
                    </div>

                    <div className="form-group">
                      <label htmlFor="modal_elective_name">Nombre de la Electiva *</label>
                      <input
                        id="modal_elective_name"
                        type="text"
                        placeholder="Ej. Electiva Profesional I"
                        value={electiveName}
                        onChange={(e) => setElectiveName(e.target.value)}
                        required
                        autoFocus
                      />
                    </div>

                    <div className="form-group">
                      <label htmlFor="modal_elective_credits">Número de Créditos</label>
                      <input
                        id="modal_elective_credits"
                        type="text"
                        maxLength={1}
                        placeholder="3"
                        value={electiveCredits}
                        onChange={(e) => setElectiveCredits(e.target.value)}
                      />
                    </div>
                  </div>
                )}
              </div>

              <div className="modal-footer">
                <button
                  type="button"
                  className="btn-secondary"
                  onClick={() => setIsAddModalOpen(false)}
                  disabled={submitting}
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  className={addMode === 'elective' ? 'btn-primary btn-purple' : 'btn-primary'}
                  disabled={
                    submitting ||
                    (addMode === 'catalog' && !selectedCourseForAdd) ||
                    (addMode === 'elective' && !electiveName.trim())
                  }
                >
                  {submitting
                    ? 'Guardando...'
                    : addMode === 'elective'
                      ? 'Crear Electiva y Asignar'
                      : 'Asignar al Semestre'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal: Cambiar Asignatura de Semestre */}
      {movingCourse && (
        <div className="modal-backdrop">
          <div className="modal-card">
            <div className="modal-header">
              <h2>Cambiar Semestre de Asignatura</h2>
              <button className="modal-close-btn" onClick={() => setMovingCourse(null)}>
                <X size={20} />
              </button>
            </div>
            <form onSubmit={handleConfirmMoveSemester}>
              <div className="modal-body">
                <p>
                  Asignatura: <strong>{movingCourse.name_course}</strong> ({movingCourse.code_course}) • <strong>{movingCourse.credits ?? 0}</strong> {movingCourse.credits === 1 ? 'crédito' : 'créditos'}
                </p>
                <p className="text-muted">
                  Semestre actual: <strong>Semestre {movingCourse.semestre}</strong>
                </p>

                <div className="form-group" style={{ marginTop: '1rem' }}>
                  <label htmlFor="target-sem">Nuevo Semestre (1 - {totalSemesters}):</label>
                  <select
                    id="target-sem"
                    value={targetSemester}
                    onChange={(e) => setTargetSemester(parseInt(e.target.value, 10))}
                    className="select-input"
                  >
                    {Array.from({ length: totalSemesters }, (_, i) => i + 1).map(num => (
                      <option key={num} value={num}>
                        Semestre {num} {num === movingCourse.semestre ? '(Actual)' : ''}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
              <div className="modal-footer">
                <button
                  type="button"
                  className="btn-secondary"
                  onClick={() => setMovingCourse(null)}
                  disabled={submitting}
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  className="btn-primary"
                  disabled={submitting || targetSemester === movingCourse.semestre}
                >
                  {submitting ? 'Guardando...' : 'Guardar Cambio'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {electivaModal && (
        <div className="modal-backdrop">
          <div className="modal-card">
            <div className="modal-header">
              <h2>{electivaModal.cursoId ? 'Modificar electiva programada' : 'Programar electiva'}</h2>
              <button className="modal-close-btn" onClick={() => setElectivaModal(null)} disabled={electivaSaving}>
                <X size={20} />
              </button>
            </div>
            <form onSubmit={guardarElectiva}>
              <div className="modal-body">
                <p className="text-muted">
                  Se programa en el período vigente, sin docente ni horario (se asignan después).
                </p>

                <div className="form-group" style={{ marginTop: '1rem' }}>
                  <label htmlFor="electiva-asignatura-busqueda">Electiva:</label>
                  <input
                    id="electiva-asignatura-busqueda"
                    type="text"
                    className="select-input"
                    placeholder="Buscar electiva por nombre o código..."
                    value={busquedaElectivaModal}
                    onChange={(e) => setBusquedaElectivaModal(e.target.value)}
                    style={{ marginBottom: '0.45rem' }}
                  />
                  {(() => {
                    const libres = (lista) => lista.filter(a => a.code_course === electivaModal.codeCourse ||
                      !electivasProg.some(p => p.codeCourse === a.code_course))
                    const baseOpciones = electivaModal.codeEspacio
                      ? libres(bancoDeEspacio(electivaModal.codeEspacio)).map(a => ({
                          ...a,
                          _tipo: esCodigoComplementaria(electivaModal.codeEspacio) ? 'Complementaria' : 'Profesional'
                        }))
                      : [
                          ...libres(bancoProfesional).map(a => ({ ...a, _tipo: 'Profesional' })),
                          ...(hayEspacioComplementariaLibre
                            ? libres(bancoComplementaria).map(a => ({ ...a, _tipo: 'Complementaria' }))
                            : [])
                        ]

                    const sel = electivaModal.codeCourse
                      ? baseOpciones.find(a => a.code_course === electivaModal.codeCourse)
                        || allElectivasDisponibles.find(a => a.code_course === electivaModal.codeCourse)
                      : null

                    const q = busquedaElectivaModal.trim().toLowerCase()
                    const filtradas = q
                      ? baseOpciones.filter(a =>
                          `${a.code_course || ''} ${a.name_course || ''}`.toLowerCase().includes(q)
                        )
                      : baseOpciones
                    const visibles = filtradas.slice(0, 50)

                    return (
                      <>
                        {sel && (
                          <div style={{
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'space-between',
                            gap: '0.5rem',
                            padding: '0.45rem 0.65rem',
                            background: '#eff6ff',
                            border: '1px solid #93c5fd',
                            borderRadius: '8px',
                            fontSize: '0.83rem',
                            color: '#1e3a8a',
                            marginBottom: '0.45rem'
                          }}>
                            <span>
                              <strong>Seleccionada:</strong> {sel.code_course} — {sel.name_course}
                              {sel.credits != null && (
                                <span style={{ marginLeft: '0.4rem', fontWeight: 600, color: '#2563eb' }}>
                                  ({sel.credits} {sel.credits === 1 ? 'crédito' : 'créditos'})
                                </span>
                              )}
                            </span>
                            <button
                              type="button"
                              onClick={() => setElectivaModal(m => ({ ...m, codeCourse: '' }))}
                              style={{ background: 'none', border: 'none', cursor: 'pointer', color: '#1e3a8a', padding: '0 0.2rem' }}
                              title="Quitar selección"
                            >
                              <X size={14} />
                            </button>
                          </div>
                        )}
                        <div style={{
                          maxHeight: '190px',
                          overflowY: 'auto',
                          border: '1px solid #cbd5e1',
                          borderRadius: '8px',
                          background: '#ffffff'
                        }}>
                          {visibles.length === 0 ? (
                            <div style={{ padding: '0.75rem', fontSize: '0.82rem', color: '#64748b', textAlign: 'center' }}>
                              No se encontraron electivas{busquedaElectivaModal ? ` para "${busquedaElectivaModal}"` : ''}.
                            </div>
                          ) : (
                            <>
                              {visibles.map(a => {
                                const elegida = a.code_course === electivaModal.codeCourse
                                return (
                                  <button
                                    key={a.code_course}
                                    type="button"
                                    onClick={() => setElectivaModal(m => ({
                                      ...m,
                                      codeCourse: a.code_course,
                                      codeEspacio: compatibles(a.code_course, m.codeEspacio) ? m.codeEspacio : ''
                                    }))}
                                    style={{
                                      width: '100%',
                                      display: 'flex',
                                      justifyContent: 'space-between',
                                      alignItems: 'center',
                                      gap: '0.5rem',
                                      padding: '0.5rem 0.7rem',
                                      border: 'none',
                                      borderBottom: '1px solid #f1f5f9',
                                      background: elegida ? '#dbeafe' : 'transparent',
                                      color: '#0f172a',
                                      fontSize: '0.82rem',
                                      textAlign: 'left',
                                      cursor: 'pointer'
                                    }}
                                  >
                                    <span><strong>{a.code_course}</strong> — {a.name_course}</span>
                                    <span style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', flexShrink: 0 }}>
                                      {!electivaModal.codeEspacio && (
                                        <span style={{
                                          fontSize: '0.7rem',
                                          color: a._tipo === 'Complementaria' ? '#7c3aed' : '#0369a1',
                                          background: a._tipo === 'Complementaria' ? '#f5f3ff' : '#f0f9ff',
                                          padding: '0.1rem 0.4rem',
                                          borderRadius: '999px'
                                        }}>
                                          {a._tipo}
                                        </span>
                                      )}
                                      <span style={{
                                        fontSize: '0.73rem',
                                        fontWeight: 600,
                                        color: '#334155',
                                        background: '#f1f5f9',
                                        padding: '0.12rem 0.45rem',
                                        borderRadius: '999px'
                                      }}>
                                        {a.credits ?? 0} cr
                                      </span>
                                    </span>
                                  </button>
                                )
                              })}
                              {filtradas.length > 50 && (
                                <div style={{ padding: '0.45rem 0.7rem', fontSize: '0.75rem', color: '#64748b', background: '#f8fafc', textAlign: 'center' }}>
                                  Mostrando 50 de {filtradas.length}. Escribe más letras del nombre o código para filtrar.
                                </div>
                              )}
                            </>
                          )}
                        </div>
                      </>
                    )
                  })()}
                </div>

                <div className="form-group" style={{ marginTop: '1rem' }}>
                  <label htmlFor="electiva-espacio">Se agrega en:</label>
                  <select
                    id="electiva-espacio"
                    className="select-input"
                    value={electivaModal.codeEspacio}
                    disabled={Boolean(electivaModal.cursoId)}
                    onChange={(e) => setElectivaModal(m => ({
                      ...m,
                      codeEspacio: e.target.value,
                      codeCourse: compatibles(m.codeCourse, e.target.value) ? m.codeCourse : ''
                    }))}
                  >
                    <option value="">Selecciona el espacio de la malla…</option>
                    {(electivaModal.cursoId
                      ? currentPensum.filter(i => i.code_course === electivaModal.codeEspacio)
                      : espaciosLibres.filter(i => compatibles(electivaModal.codeCourse, i.code_course))
                    ).map(i => (
                      <option key={i.code_course} value={i.code_course}>
                        {i.name_course} · Semestre {i.semestre}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="form-group" style={{ marginTop: '1rem' }}>
                  <label htmlFor="electiva-cupos">Cupos:</label>
                  <input
                    id="electiva-cupos"
                    type="number"
                    min="1"
                    inputMode="numeric"
                    className="select-input"
                    value={electivaModal.cupos}
                    onChange={(e) => setElectivaModal(m => ({ ...m, cupos: e.target.value }))}
                  />
                </div>
              </div>
              <div className="modal-footer">
                <button type="button" className="btn-secondary" onClick={() => setElectivaModal(null)} disabled={electivaSaving}>
                  Cancelar
                </button>
                <button type="submit" className="btn-primary" disabled={electivaSaving}>
                  {electivaSaving ? 'Guardando...' : (electivaModal.cursoId ? 'Guardar cambios' : 'Programar')}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  )
}