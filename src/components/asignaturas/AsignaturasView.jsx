import React, { useState, useEffect, useMemo, useDeferredValue } from 'react'
import { Plus, Search, Edit2, Trash2, RotateCcw, Library, BookOpen, AlertTriangle, Award, Sparkles, Building2, Clock, ChevronLeft, ChevronRight } from 'lucide-react'
import { createAsignatura, updateAsignatura, cambiarEstadoAsignatura, getFacultades } from '../../services/academicService'

const PAGE_SIZE = 48

export default function AsignaturasView({
  asignaturas,
  programas,
  pensumList,
  onRefresh,
  onShowToast
}) {
  const [searchTerm, setSearchTerm] = useState('')
  const deferredSearch = useDeferredValue(searchTerm)
  const [soloEnCarrera, setSoloEnCarrera] = useState(true)
  const [currentPage, setCurrentPage] = useState(1)
  const [isModalOpen, setIsModalOpen] = useState(false)
  const [editingAsignatura, setEditingAsignatura] = useState(null)
  const [deletingAsignatura, setDeletingAsignatura] = useState(null)
  const [submitting, setSubmitting] = useState(false)
  const [facultadesList, setFacultadesList] = useState([])

  // Cargar facultades desde la tabla 'Facultad' de la base de datos Supabase
  const loadFacultadesFromDb = async () => {
    try {
      const data = await getFacultades()
      if (data) {
        setFacultadesList(data)
      }
    } catch (err) {
      console.warn('Error al obtener facultades de la BD:', err)
    }
  }

  useEffect(() => {
    loadFacultadesFromDb()
  }, [])

  // Form state
  const [formData, setFormData] = useState({
    code_course: '',
    name_course: '',
    credits: 3,
    is_elective: false,
    es_complementaria: false,
    es_basica: false,
    id_facultad: '',
    horas_semanales: ''
  })

  // Índices O(1) memoizados para evitar miles de .filter()/.find() por render
  const facultadById = useMemo(() => {
    const map = new Map()
    for (const f of facultadesList) {
      map.set(String(f.id), f.nombre || f.Nombre || '')
    }
    return map
  }, [facultadesList])

  const programsByCourse = useMemo(() => {
    const progByCode = new Map(programas.map(p => [p.code_program, p]))
    const codesByCourse = new Map()
    for (const item of pensumList) {
      if (!codesByCourse.has(item.code_course)) {
        codesByCourse.set(item.code_course, new Set())
      }
      codesByCourse.get(item.code_course).add(item.code_program)
    }
    const result = new Map()
    for (const [codeCourse, progCodes] of codesByCourse.entries()) {
      const list = []
      for (const pc of progCodes) {
        const prog = progByCode.get(pc)
        if (prog) list.push(prog)
      }
      result.set(codeCourse, list)
    }
    return result
  }, [pensumList, programas])

  // Filtered courses (memoizado + búsqueda diferida para evitar congelamiento con miles de materias)
  const filteredAsignaturas = useMemo(() => {
    const query = deferredSearch.trim().toLowerCase()
    return asignaturas.filter(a => {
      if (soloEnCarrera && !(programsByCourse.get(a.code_course)?.length > 0)) {
        return false
      }
      if (!query) return true
      const facName = facultadById.get(String(a.id_facultad || '')) || a.facultad || ''
      return (
        (a.code_course && a.code_course.toLowerCase().includes(query)) ||
        (a.name_course && a.name_course.toLowerCase().includes(query)) ||
        (facName && facName.toLowerCase().includes(query)) ||
        (a.id_facultad && String(a.id_facultad).includes(query))
      )
    })
  }, [asignaturas, deferredSearch, facultadById, soloEnCarrera, programsByCourse])

  useEffect(() => {
    setCurrentPage(1)
  }, [deferredSearch, soloEnCarrera])

  const totalPages = Math.max(1, Math.ceil(filteredAsignaturas.length / PAGE_SIZE))
  const safePage = Math.min(currentPage, totalPages)
  const pageStart = (safePage - 1) * PAGE_SIZE
  const visibleAsignaturas = useMemo(
    () => filteredAsignaturas.slice(pageStart, pageStart + PAGE_SIZE),
    [filteredAsignaturas, pageStart]
  )

  const handleOpenCreateModal = async (isElectivePreset = false) => {
    setEditingAsignatura(null)
    await loadFacultadesFromDb()

    setFormData({
      code_course: '',
      name_course: '',
      credits: isElectivePreset ? '' : 3,
      is_elective: isElectivePreset,
      es_complementaria: false,
      es_basica: false,
      id_facultad: '',
      horas_semanales: ''
    })
    setIsModalOpen(true)
  }

  const handleOpenEditModal = async (asig) => {
    setEditingAsignatura(asig)
    await loadFacultadesFromDb()

    setFormData({
      code_course: asig.code_course,
      name_course: asig.name_course,
      credits: asig.credits !== undefined && asig.credits !== null && asig.credits > 0 ? asig.credits : '',
      is_elective: Boolean(asig.is_elective || asig.name_course?.toLowerCase().includes('electiv')),
      es_complementaria: Boolean(asig.es_complementaria),
      es_basica: Boolean(asig.es_basica),
      id_facultad: asig.id_facultad ? String(asig.id_facultad) : '',
      horas_semanales: asig.horas_semanales ? String(asig.horas_semanales) : ''
    })
    setIsModalOpen(true)
  }

  const handleToggleElective = (checked) => {
    setFormData(prev => {
      const newEsComplementaria = checked ? prev.es_complementaria : false
      const newEsBasica = checked ? false : prev.es_basica
      let newIdFacultad = prev.id_facultad
      if (checked && newEsComplementaria) {
        newIdFacultad = '2'
      } else if (!checked && newEsBasica) {
        newIdFacultad = '3'
      } else if (!checked && prev.id_facultad === '2') {
        newIdFacultad = ''
      }
      return {
        ...prev,
        is_elective: checked,
        credits: checked && prev.credits === 3 ? '' : prev.credits,
        es_complementaria: newEsComplementaria,
        es_basica: newEsBasica,
        id_facultad: newIdFacultad
      }
    })
  }

  const handleToggleComplementaria = (checked) => {
    setFormData(prev => ({
      ...prev,
      es_complementaria: checked,
      es_basica: false,
      id_facultad: checked ? '2' : (prev.id_facultad === '2' ? '' : prev.id_facultad)
    }))
  }

  const handleToggleBasica = (checked) => {
    setFormData(prev => ({
      ...prev,
      es_basica: checked,
      es_complementaria: false,
      id_facultad: checked ? '3' : (prev.id_facultad === '3' ? '' : prev.id_facultad)
    }))
  }

  const handleSubmit = async (e) => {
    e.preventDefault()
    const nameClean = formData.name_course.trim()

    if (!nameClean) {
      onShowToast('El nombre de la asignatura es obligatorio', 'error')
      return
    }
    if (nameClean.length > 100) {
      onShowToast('El nombre de la asignatura no puede exceder 100 caracteres', 'error')
      return
    }

    const codeClean = formData.code_course.trim().toUpperCase()
    if (!editingAsignatura && !/^[A-Z0-9]{1,8}$/.test(codeClean)) {
      onShowToast('El código debe ser alfanumérico y tener entre 1 y 8 caracteres, sin espacios ni guiones', 'error')
      return
    }

    const creditsParsed = parseInt(formData.credits, 10)
    const creditsNum = isNaN(creditsParsed) || creditsParsed < 0 ? 0 : creditsParsed

    const horasTxt = String(formData.horas_semanales ?? '').trim().replace(',', '.')
    if (!horasTxt) {
      onShowToast('Las horas semanales son obligatorias (número entre 0 y 20, ej. 3 o 5.5)', 'error')
      return
    }
    const horasNum = Number(horasTxt)
    if (!Number.isFinite(horasNum) || horasNum < 0 || horasNum > 20 || Math.round(horasNum * 10) !== horasNum * 10) {
      onShowToast('Las horas semanales deben estar entre 0 y 20 (máximo 1 decimal, ej. 4.5 o 5.5)', 'error')
      return
    }

    setSubmitting(true)
    try {
      if (editingAsignatura) {
        await updateAsignatura(editingAsignatura.code_course, {
          name_course: nameClean,
          credits: creditsNum,
          is_elective: formData.is_elective,
          es_complementaria: formData.es_complementaria,
          es_basica: formData.es_basica,
          id_facultad: formData.id_facultad,
          horas_semanales: horasNum
        })
        onShowToast('Asignatura actualizada exitosamente', 'success')
      } else {
        await createAsignatura({
          code_course: codeClean,
          name_course: nameClean,
          credits: creditsNum,
          is_elective: formData.is_elective,
          es_complementaria: formData.es_complementaria,
          es_basica: formData.es_basica,
          id_facultad: formData.id_facultad,
          horas_semanales: horasNum
        })
        onShowToast(formData.is_elective ? 'Electiva registrada exitosamente' : 'Asignatura registrada exitosamente', 'success')
      }
      setIsModalOpen(false)
      onRefresh()
    } catch (err) {
      onShowToast(`Error: ${err.message || 'No se pudo guardar la asignatura'}`, 'error')
    } finally {
      setSubmitting(false)
    }
  }

  const handleToggleEstado = async () => {
    if (!deletingAsignatura) return
    const nuevoEstado = deletingAsignatura.activo === false
    setSubmitting(true)
    try {
      await cambiarEstadoAsignatura(deletingAsignatura.code_course, nuevoEstado)
      onShowToast(
        nuevoEstado
          ? `Asignatura ${deletingAsignatura.code_course} reactivada`
          : `Asignatura ${deletingAsignatura.code_course} desactivada. Se conservaron sus mallas e historial.`,
        'success'
      )
      setDeletingAsignatura(null)
      onRefresh()
    } catch (err) {
      onShowToast(`Error al cambiar el estado: ${err.message}`, 'error')
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <div className="section-container">
      {/* Header Bar */}
      <div className="section-header">
        <div>
          <h1 className="section-title">Banco Global de Asignaturas (Materias)</h1>
          <p className="section-description">
            Gestiona el catálogo de materias y electivas disponibles, asociadas directamente a las facultades de la Base de Datos.
          </p>
        </div>
        <div className="section-header-actions" style={{ display: 'flex', gap: '0.75rem' }}>
          <button className="btn-secondary" onClick={() => handleOpenCreateModal(true)} title="Crear una materia electiva">
            <Sparkles size={18} className="text-purple" />
            <span>+ Crear Electiva</span>
          </button>
          <button className="btn-primary" onClick={() => handleOpenCreateModal(false)}>
            <Plus size={18} />
            <span>Nueva Asignatura</span>
          </button>
        </div>
      </div>

      {/* Control Bar */}
      <div className="control-bar" style={{ flexWrap: 'wrap', gap: '0.75rem' }}>
        <div className="search-box">
          <Search size={18} className="search-icon" />
          <input
            type="text"
            placeholder="Digita el código, nombre o facultad de la asignatura..."
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
          />
        </div>
        <label
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            gap: '0.45rem',
            padding: '0.48rem 0.85rem',
            borderRadius: '999px',
            border: `1px solid ${soloEnCarrera ? '#93c5fd' : '#cbd5e1'}`,
            background: soloEnCarrera ? '#eff6ff' : '#ffffff',
            color: soloEnCarrera ? '#1d4ed8' : '#475569',
            fontSize: '0.84rem',
            fontWeight: 600,
            cursor: 'pointer',
            userSelect: 'none',
            whiteSpace: 'nowrap'
          }}
          title="Mostrar únicamente las asignaturas que pertenecen al pensum de al menos una carrera"
        >
          <input
            type="checkbox"
            checked={soloEnCarrera}
            onChange={(e) => setSoloEnCarrera(e.target.checked)}
            style={{ accentColor: '#2563eb', cursor: 'pointer' }}
          />
          <span>Solo en carreras ({programsByCourse.size})</span>
        </label>
        <div className="stats-pill">
          <span>
            {deferredSearch.trim() || soloEnCarrera
              ? <>Mostrando: <strong>{filteredAsignaturas.length}</strong> de {asignaturas.length}</>
              : <>Total materias: <strong>{asignaturas.length}</strong></>}
          </span>
          <span className="stats-separator">•</span>
          <span>Facultades en BD: <strong>{facultadesList.length}</strong></span>
        </div>
      </div>

      {/* Asignaturas Grid / Table */}
      {filteredAsignaturas.length === 0 ? (
        <div className="empty-state-card">
          <Library size={48} className="empty-icon" />
          <h3>No se encontraron asignaturas</h3>
          <p>
            {searchTerm
              ? 'No hay materias que coincidan con la búsqueda.'
              : 'Aún no hay asignaturas registradas en el catálogo. Crea una para comenzar.'}
          </p>
          {!searchTerm && (
            <button className="btn-primary" onClick={() => handleOpenCreateModal(false)}>
              <Plus size={16} /> Crear primera asignatura
            </button>
          )}
        </div>
      ) : (
        <>
        <div className="cards-grid">
          {visibleAsignaturas.map((asig) => {
            const taughtPrograms = programsByCourse.get(asig.code_course) || []
            const isElective = asig.is_elective || asig.name_course?.toLowerCase().includes('electiv')
            const facDisplayName = facultadById.get(String(asig.id_facultad || ''))
              || asig.facultad
              || (asig.id_facultad ? `Facultad ID ${asig.id_facultad}` : null)
            return (
              <div
                key={asig.code_course}
                className="item-card course-card"
                style={asig.activo === false ? { opacity: 0.78 } : undefined}
              >
                <div className="item-card-header">
                  <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', flexWrap: 'wrap' }}>
                    <div className="badge-code badge-course">{asig.code_course}</div>
                    {asig.activo === false && (
                      <span
                        className="pensum-elective-pill"
                        style={{ background: 'rgba(100, 116, 139, 0.12)', color: '#64748b', borderColor: 'rgba(100, 116, 139, 0.28)' }}
                        title="Esta asignatura no se puede seleccionar en nuevas mallas"
                      >
                        Inactiva
                      </span>
                    )}
                    {isElective && (
                      <span className="pensum-elective-pill" title="Asignatura Electiva">
                        <Sparkles size={11} /> Electiva
                      </span>
                    )}
                    {asig.es_complementaria && (
                      <span className="pensum-elective-pill" style={{ background: 'rgba(59, 130, 246, 0.15)', color: '#3b82f6', borderColor: 'rgba(59, 130, 246, 0.3)' }} title="Asignatura Complementaria (Facultad ID 2)">
                        Complementaria
                      </span>
                    )}
                    {asig.es_basica && (
                      <span className="pensum-elective-pill" style={{ background: 'rgba(16, 185, 129, 0.15)', color: '#10b981', borderColor: 'rgba(16, 185, 129, 0.3)' }} title="Asignatura Básica (Facultad ID 3)">
                        Básica
                      </span>
                    )}
                    {facDisplayName && (
                      <span className="badge-group" title="Facultad de la BD" style={{ display: 'inline-flex', alignItems: 'center', gap: '0.2rem' }}>
                        <Building2 size={11} /> {facDisplayName}
                      </span>
                    )}
                  </div>
                  <div className="header-badges-right">
                    <span className="badge-credits" title="Créditos académicos">
                      <Award size={12} />
                      {asig.credits && asig.credits > 0 ? `${asig.credits} ${asig.credits === 1 ? 'crédito' : 'créditos'}` : '? créditos'}
                    </span>
                    <div className="badge-count" title="Presente en estos programas">
                      {taughtPrograms.length} {taughtPrograms.length === 1 ? 'carrera' : 'carreras'}
                    </div>
                  </div>
                </div>

                <h3 className="item-card-title">{asig.name_course}</h3>

                <div className="course-programs-tags">
                  {taughtPrograms.length > 0 ? (
                    taughtPrograms.map(p => (
                      <span key={p.code_program} className="prog-tag" title={p.name_program}>
                        <BookOpen size={12} /> {p.code_program}
                      </span>
                    ))
                  ) : (
                    <span className="prog-tag-empty">Sin asignar a ningún pensum</span>
                  )}
                </div>

                <div className="course-credits-meta" style={{ marginBottom: '0.5rem' }} title="Horas semanales para la carga docente">
                  <Clock size={14} className="text-primary" />
                  {asig.horas_semanales
                    ? <><strong>{asig.horas_semanales}</strong> h/semana</>
                    : <span style={{ opacity: 0.7 }}>Sin horas definidas</span>}
                </div>

                <div className="item-card-actions">
                  <span className="course-credits-meta">
                    <Award size={14} className="text-primary" />
                    <strong>{asig.credits && asig.credits > 0 ? asig.credits : '?'}</strong> {asig.credits === 1 ? 'crédito académico' : 'créditos académicos'}
                  </span>
                  <div className="action-buttons-group">
                    <button
                      className="btn-icon"
                      onClick={() => handleOpenEditModal(asig)}
                      title="Editar asignatura"
                    >
                      <Edit2 size={16} />
                    </button>
                    <button
                      className={`btn-icon ${asig.activo === false ? 'text-success' : 'text-danger'}`}
                      onClick={() => setDeletingAsignatura(asig)}
                      title={asig.activo === false ? 'Reactivar asignatura' : 'Desactivar asignatura'}
                      aria-label={asig.activo === false ? 'Reactivar asignatura' : 'Desactivar asignatura'}
                    >
                      {asig.activo === false ? <RotateCcw size={16} /> : <Trash2 size={16} />}
                    </button>
                  </div>
                </div>
              </div>
            )
          })}
        </div>

        {totalPages > 1 && (
          <div style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            flexWrap: 'wrap',
            gap: '0.75rem',
            marginTop: '1.25rem',
            padding: '0.75rem 1rem',
            background: '#ffffff',
            border: '1px solid #cbd5e1',
            borderRadius: '10px'
          }}>
            <span style={{ fontSize: '0.86rem', color: '#475569' }}>
              Mostrando <strong>{pageStart + 1}–{Math.min(pageStart + PAGE_SIZE, filteredAsignaturas.length)}</strong> de <strong>{filteredAsignaturas.length}</strong> asignaturas (página {safePage} de {totalPages})
            </span>
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
              <button
                type="button"
                className="btn-secondary btn-sm"
                onClick={() => {
                  setCurrentPage(p => Math.max(1, p - 1))
                  window.scrollTo({ top: 0, behavior: 'smooth' })
                }}
                disabled={safePage <= 1}
              >
                <ChevronLeft size={16} /> Anterior
              </button>
              <button
                type="button"
                className="btn-secondary btn-sm"
                onClick={() => {
                  setCurrentPage(p => Math.min(totalPages, p + 1))
                  window.scrollTo({ top: 0, behavior: 'smooth' })
                }}
                disabled={safePage >= totalPages}
              >
                Siguiente <ChevronRight size={16} />
              </button>
            </div>
          </div>
        )}
        </>
      )}

      {/* Modal Crear / Editar Asignatura */}
      {isModalOpen && (
        <div className="modal-backdrop">
          <div className="modal-card">
            <div className="modal-header">
              <h2>{editingAsignatura ? 'Editar Asignatura' : formData.is_elective ? 'Nueva Electiva' : 'Nueva Asignatura'}</h2>
              <button className="modal-close-btn" onClick={() => setIsModalOpen(false)}>×</button>
            </div>
            <form onSubmit={handleSubmit}>
              <div className="modal-body">
                {/* Apartado para Settear 'Es Electiva: Verdadero/Falso' y Seleccionar Grupo traído de la BD */}
                <div className="elective-group-setting-card">
                  <div className="setting-row">
                    <label className="checkbox-setting-label">
                      <input
                        type="checkbox"
                        checked={formData.is_elective}
                        onChange={(e) => handleToggleElective(e.target.checked)}
                        className="checkbox-input-custom"
                      />
                      <span className="checkbox-label-text">
                        <Sparkles size={16} className={formData.is_elective ? 'text-purple' : 'text-muted'} />
                        <strong>Es Electiva:</strong>{' '}
                        {formData.is_elective ? (
                          <span className="badge-true">Verdadero (Sí)</span>
                        ) : (
                          <span className="badge-false">Falso (No)</span>
                        )}
                      </span>
                    </label>
                  </div>

                  <div className="setting-row" style={{ marginTop: '0.5rem', opacity: formData.is_elective ? 1 : 0.5 }}>
                    <label
                      className="checkbox-setting-label"
                      style={{ cursor: formData.is_elective ? 'pointer' : 'not-allowed' }}
                      title={!formData.is_elective ? 'Solo se puede activar si "Es Electiva" está marcada' : ''}
                    >
                      <input
                        type="checkbox"
                        checked={formData.es_complementaria}
                        disabled={!formData.is_elective}
                        onChange={(e) => handleToggleComplementaria(e.target.checked)}
                        className="checkbox-input-custom"
                      />
                      <span className="checkbox-label-text">
                        <BookOpen size={16} className={formData.es_complementaria ? 'text-primary' : 'text-muted'} />
                        <strong>Electiva Complementaria:</strong>{' '}
                        {!formData.is_elective ? (
                          <span className="badge-false" style={{ opacity: 0.8 }}>(Requiere ser Electiva)</span>
                        ) : formData.es_complementaria ? (
                          <span className="badge-true" style={{ background: 'rgba(59, 130, 246, 0.15)', color: '#3b82f6', borderColor: 'rgba(59, 130, 246, 0.3)' }}>Sí (Facultad ID 2)</span>
                        ) : (
                          <span className="badge-false">No</span>
                        )}
                      </span>
                    </label>
                  </div>

                  <div className="setting-row" style={{ marginTop: '0.5rem', opacity: (!formData.is_elective && !formData.es_complementaria) ? 1 : 0.5 }}>
                    <label
                      className="checkbox-setting-label"
                      style={{ cursor: (!formData.is_elective && !formData.es_complementaria) ? 'pointer' : 'not-allowed' }}
                      title={(formData.is_elective || formData.es_complementaria) ? 'Solo se puede activar si NO es electiva ni complementaria' : ''}
                    >
                      <input
                        type="checkbox"
                        checked={formData.es_basica}
                        disabled={formData.is_elective || formData.es_complementaria}
                        onChange={(e) => handleToggleBasica(e.target.checked)}
                        className="checkbox-input-custom"
                      />
                      <span className="checkbox-label-text">
                        <Library size={16} className={formData.es_basica ? 'text-success' : 'text-muted'} />
                        <strong>Asignatura Básica:</strong>{' '}
                        {(formData.is_elective || formData.es_complementaria) ? (
                          <span className="badge-false" style={{ opacity: 0.8 }}>(No puede ser electiva)</span>
                        ) : formData.es_basica ? (
                          <span className="badge-true" style={{ background: 'rgba(16, 185, 129, 0.15)', color: '#10b981', borderColor: 'rgba(16, 185, 129, 0.3)' }}>Sí (Facultad ID 3)</span>
                        ) : (
                          <span className="badge-false">No</span>
                        )}
                      </span>
                    </label>
                  </div>

                  {(() => {
                    const isFacultyLocked = Boolean(formData.es_complementaria || formData.es_basica)
                    return (
                      <div className="form-group" style={{ marginTop: '0.75rem' }}>
                        <label htmlFor="modal_id_facultad" className="setting-select-label">
                          Facultad
                        </label>
                        <select
                          id="modal_id_facultad"
                          value={formData.id_facultad}
                          onChange={(e) => setFormData({ ...formData, id_facultad: e.target.value })}
                          disabled={isFacultyLocked}
                          className="select-input"
                          style={{
                            marginTop: '0.35rem',
                            opacity: isFacultyLocked ? 0.65 : 1,
                            cursor: isFacultyLocked ? 'not-allowed' : 'default',
                            backgroundColor: isFacultyLocked ? 'rgba(255, 255, 255, 0.05)' : undefined
                          }}
                        >
                          <option value="">-- Seleccionar Facultad --</option>
                          {facultadesList.length === 0 ? (
                            <option value="" disabled>No hay facultades en la base de datos</option>
                          ) : (
                            facultadesList.map((f, idx) => {
                              const val = f.id ? String(f.id) : ''
                              const nameText = f.nombre || f.Nombre || f.name || `Facultad ${f.id || idx + 1}`
                              const descText = f.descripcion || f.Descripcion || f.descripción || ''
                              const label = descText ? `${nameText} — ${descText}` : nameText
                              return (
                                <option key={f.id || idx} value={val}>
                                  {label}
                                </option>
                              )
                            })
                          )}
                        </select>
                        {isFacultyLocked && (
                          <small className="form-hint" style={{ marginTop: '0.35rem', display: 'block', color: '#60a5fa' }}>
                            🔒 Campo de facultad bloqueado: Asignada automáticamente a Facultad ID {formData.id_facultad} ({formData.es_complementaria ? 'Complementaria' : 'Básica'}).
                          </small>
                        )}
                      </div>
                    )
                  })()}
                </div>

                <div className="form-group">
                  <label htmlFor="code_course">
                    Código de la Asignatura <span className="text-danger">*</span>
                  </label>
                  <input
                    id="code_course"
                    type="text"
                    placeholder="Ej. MAT101, PROG201, ELE101"
                    maxLength={8}
                    pattern="[A-Za-z0-9]{1,8}"
                    title="Entre 1 y 8 caracteres alfanuméricos, sin espacios ni guiones"
                    value={formData.code_course}
                    onChange={(e) => setFormData({ ...formData, code_course: e.target.value })}
                    disabled={!!editingAsignatura}
                    required={!editingAsignatura}
                  />
                  {editingAsignatura ? (
                    <small className="form-hint">El código de la materia es clave primaria y no puede modificarse.</small>
                  ) : (
                    <small className="form-hint">
                      El código de la asignatura es obligatorio y debe ser único. El sistema convertirá las letras a mayúsculas.
                    </small>
                  )}
                </div>

                <div className="form-group">
                  <label htmlFor="name_course">Nombre de la Asignatura *</label>
                  <input
                    id="name_course"
                    type="text"
                    placeholder={formData.is_elective ? "Ej. Inteligencia Artificial, Robótica, Marketing Digital" : "Ej. Cálculo Diferencial, Bases de Datos"}
                    value={formData.name_course}
                    onChange={(e) => setFormData({ ...formData, name_course: e.target.value })}
                    maxLength={100}
                    required
                    autoFocus
                  />
                  <small className="form-hint">Máximo 100 caracteres. El nombre debe ser único en el catálogo.</small>
                </div>

                <div className="form-group">
                  <label htmlFor="credits">Número de Créditos</label>
                  <input
                    id="credits"
                    type="text"
                    placeholder="?"
                    value={formData.credits}
                    onChange={(e) => setFormData({ ...formData, credits: e.target.value })}
                  />
                  <small className="form-hint">
                    Muestra '?' si los créditos están vacíos o sin definir aún.
                  </small>
                </div>

                <div className="form-group">
                  <label htmlFor="horas_semanales">Horas semanales *</label>
                  <input
                    id="horas_semanales"
                    type="number"
                    min="0"
                    max="20"
                    step="0.1"
                    required
                    placeholder="Ej. 4 o 5.5"
                    value={formData.horas_semanales}
                    onChange={(e) => setFormData({ ...formData, horas_semanales: e.target.value })}
                  />
                  <small className="form-hint">
                    Obligatorio. Se usa para la carga académica del docente (entre 0 y 20 h semanales, acepta 1 decimal).
                  </small>
                </div>
              </div>

              <div className="modal-footer">
                <button
                  type="button"
                  className="btn-secondary"
                  onClick={() => setIsModalOpen(false)}
                  disabled={submitting}
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  className={formData.is_elective ? 'btn-primary btn-purple' : 'btn-primary'}
                  disabled={submitting || (!formData.name_course.trim())}
                >
                  {submitting ? 'Guardando...' : editingAsignatura ? 'Actualizar' : formData.is_elective ? 'Crear Electiva' : 'Crear Asignatura'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal Confirmar Desactivación / Reactivación */}
      {deletingAsignatura && (
        <div className="modal-backdrop">
          <div className="modal-card">
            <div className="modal-header">
              <div className="modal-title-with-icon">
                <AlertTriangle className="text-danger" size={24} />
                <h2>{deletingAsignatura.activo === false ? 'Confirmar Reactivación' : 'Confirmar Desactivación'}</h2>
              </div>
              <button className="modal-close-btn" onClick={() => setDeletingAsignatura(null)}>×</button>
            </div>
            <div className="modal-body">
              <p>
                {deletingAsignatura.activo === false
                  ? <>¿Deseas reactivar la asignatura <strong>{deletingAsignatura.name_course}</strong> ({deletingAsignatura.code_course}) para permitir que vuelva a seleccionarse en nuevas mallas?</>
                  : <>¿Deseas desactivar la asignatura <strong>{deletingAsignatura.name_course}</strong> ({deletingAsignatura.code_course})?</>}
              </p>
              {deletingAsignatura.activo !== false && (
                <div className="alert-warning-box">
                  <p><strong>Importante:</strong> no se borrará la asignatura ni sus relaciones. Las mallas existentes conservarán la referencia; la asignatura no estará disponible para nuevas mallas.</p>
                </div>
              )}
            </div>
            <div className="modal-footer">
              <button
                type="button"
                className="btn-secondary"
                onClick={() => setDeletingAsignatura(null)}
                disabled={submitting}
              >
                Cancelar
              </button>
              <button
                type="button"
                className={deletingAsignatura.activo === false ? 'btn-primary' : 'btn-danger'}
                onClick={handleToggleEstado}
                disabled={submitting}
              >
                {submitting
                  ? 'Guardando...'
                  : deletingAsignatura.activo === false
                    ? 'Sí, Reactivar Asignatura'
                    : 'Sí, Desactivar Asignatura'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
