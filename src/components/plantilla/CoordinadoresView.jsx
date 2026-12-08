import React, { useState, useEffect } from 'react'
import {
  Users,
  Plus,
  Search,
  Edit2,
  Trash2,
  Mail,
  Smartphone,
  IdCard,
  BookOpen,
  CheckCircle2,
  XCircle,
  AlertTriangle,
  Award,
  Briefcase
} from 'lucide-react'
import {
  getCoordinadores,
  getDocentes,
  createCoordinador,
  updateCoordinador,
  deleteCoordinador
} from '../../services/academicService'

// Escalafón Docente
const CATEGORIAS = [
  'Auxiliar',
  'Asistente',
  'Asociado',
  'Titular'
]

// Modalidad / Tipo de Contrato
const TIPOS_CONTRATO = [
  'Nombrado',
  'Ocasional',
  'Cátedra'
]

export default function CoordinadoresView({
  programas,
  onShowToast
}) {
  const [coordinadores, setCoordinadores] = useState([])
  const [docentes, setDocentes] = useState([])
  const [loading, setLoading] = useState(true)
  const [searchTerm, setSearchTerm] = useState('')
  const [programFilter, setProgramFilter] = useState('ALL')
  const [categoryFilter, setCategoryFilter] = useState('ALL')
  const [contractFilter, setContractFilter] = useState('ALL')
  const [isModalOpen, setIsModalOpen] = useState(false)
  const [busquedaDocente, setBusquedaDocente] = useState('')
  const [editingCoord, setEditingCoord] = useState(null)
  const [deletingCoord, setDeletingCoord] = useState(null)
  const [submitting, setSubmitting] = useState(false)

  // Form state (vinculado a un docente existente + programa + correo de coordinación)
  const [formData, setFormData] = useState({
    docente_id: '',
    correo_institucional: '',
    code_program: '',
    activo: true
  })

  const loadData = async () => {
    setLoading(true)
    try {
      const [coordsData, docsData] = await Promise.all([
        getCoordinadores(),
        getDocentes().catch(() => [])
      ])
      setCoordinadores(coordsData || [])
      setDocentes(Array.isArray(docsData) ? docsData.filter(d => d.estado !== false && d.activo !== false) : [])
    } catch (err) {
      console.error('Error al cargar coordinadores:', err)
      onShowToast?.('Error al cargar la lista de coordinadores: ' + err.message, 'error')
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    loadData()
  }, [])

  const handleOpenCreate = () => {
    setEditingCoord(null)
    setBusquedaDocente('')
    const progInicial = programas[0] || null
    setFormData({
      docente_id: docentes[0]?.id != null ? String(docentes[0].id) : '',
      correo_institucional: progInicial?.correo_coordinacion || '',
      code_program: progInicial?.code_program || '',
      activo: true
    })
    setIsModalOpen(true)
  }

  const handleOpenEdit = (coord) => {
    setEditingCoord(coord)
    setBusquedaDocente('')
    setFormData({
      docente_id: coord.docente_id != null ? String(coord.docente_id) : '',
      correo_institucional: coord.correo_institucional || '',
      code_program: coord.code_program || '',
      activo: coord.activo ?? true
    })
    setIsModalOpen(true)
  }

  const handleSubmit = async (e) => {
    e.preventDefault()
    if (!formData.docente_id) {
      onShowToast?.('Debe seleccionar un docente', 'warning')
      return
    }
    if (!formData.code_program) {
      onShowToast?.('Debe seleccionar un programa académico', 'warning')
      return
    }
    if (!formData.correo_institucional.trim()) {
      onShowToast?.('El correo institucional de coordinación es obligatorio', 'warning')
      return
    }

    setSubmitting(true)
    try {
      const payload = {
        docente_id: Number(formData.docente_id),
        code_program: formData.code_program,
        correo_institucional: formData.correo_institucional.trim().toLowerCase(),
        activo: Boolean(formData.activo)
      }

      if (editingCoord) {
        await updateCoordinador(editingCoord.id, payload)
        onShowToast?.('Coordinador actualizado correctamente', 'success')
      } else {
        await createCoordinador(payload)
        onShowToast?.('Coordinador designado exitosamente', 'success')
      }
      setIsModalOpen(false)
      loadData()
    } catch (err) {
      console.error('Error al guardar coordinador:', err)
      onShowToast?.(err.message || 'Error al guardar coordinador', 'error')
    } finally {
      setSubmitting(false)
    }
  }

  const handleDelete = async () => {
    if (!deletingCoord) return
    setSubmitting(true)
    try {
      await deleteCoordinador(deletingCoord.id)
      onShowToast?.('Coordinador eliminado correctamente', 'success')
      setDeletingCoord(null)
      loadData()
    } catch (err) {
      console.error('Error al eliminar coordinador:', err)
      onShowToast?.(err.message || 'Error al eliminar coordinador', 'error')
    } finally {
      setSubmitting(false)
    }
  }

  // Filtrado
  const filteredCoordinadores = coordinadores.filter(c => {
    const term = searchTerm.toLowerCase()
    const matchesSearch =
      (c.nombre_completo || '').toLowerCase().includes(term) ||
      (c.identificacion || '').toLowerCase().includes(term) ||
      (c.correo_institucional || '').toLowerCase().includes(term) ||
      (c.name_program || '').toLowerCase().includes(term) ||
      (c.categoria || '').toLowerCase().includes(term) ||
      (c.tipo_contrato || '').toLowerCase().includes(term)

    const matchesProgram =
      programFilter === 'ALL' || c.code_program === programFilter

    const matchesCategory =
      categoryFilter === 'ALL' || (c.categoria || 'Auxiliar') === categoryFilter

    const matchesContract =
      contractFilter === 'ALL' || (c.tipo_contrato || 'Nombrado') === contractFilter

    return matchesSearch && matchesProgram && matchesCategory && matchesContract
  })

  return (
    <div className="view-container">
      {/* Encabezado */}
      <div className="view-header">
        <div>
          <h1 className="view-title flex-align-center" style={{ gap: '0.75rem' }}>
            <Users size={28} className="text-primary" />
            Gestión de Coordinadores
          </h1>
          <p className="view-subtitle">
            Administra los coordinadores académicos, su categoría, tipo de contrato y programa vinculado
          </p>
        </div>
        <button className="btn-primary" onClick={handleOpenCreate}>
          <Plus size={18} />
          <span>Nuevo Coordinador</span>
        </button>
      </div>

      {/* Barra de Filtros y Búsqueda */}
      <div className="view-filters-card" style={{ display: 'flex', gap: '0.75rem', flexWrap: 'wrap', marginBottom: '1.5rem' }}>
        <div className="search-box-wrapper" style={{ flex: 1, minWidth: '220px' }}>
          <Search size={18} className="search-icon" />
          <input
            type="text"
            className="search-input"
            placeholder="Buscar por nombre, ID, correo, contrato, carrera..."
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
          />
        </div>

        {/* Filtro por Tipo de Contrato */}
        <select
          className="filter-select"
          value={contractFilter}
          onChange={(e) => setContractFilter(e.target.value)}
          style={{ minWidth: '160px' }}
        >
          <option value="ALL">Todos los contratos</option>
          {TIPOS_CONTRATO.map(tc => (
            <option key={tc} value={tc}>Contrato: {tc}</option>
          ))}
        </select>

        {/* Filtro por Categoría */}
        <select
          className="filter-select"
          value={categoryFilter}
          onChange={(e) => setCategoryFilter(e.target.value)}
          style={{ minWidth: '160px' }}
        >
          <option value="ALL">Todas las categorías</option>
          {CATEGORIAS.map(cat => (
            <option key={cat} value={cat}>Categoría: {cat}</option>
          ))}
        </select>

        {/* Filtro por Programa */}
        <select
          className="filter-select"
          value={programFilter}
          onChange={(e) => setProgramFilter(e.target.value)}
          style={{ minWidth: '180px' }}
        >
          <option value="ALL">Todos los programas</option>
          {programas.map(p => (
            <option key={p.code_program} value={p.code_program}>
              {p.name_program} ({p.code_program})
            </option>
          ))}
        </select>
      </div>

      {/* Lista de Coordinadores */}
      {loading ? (
        <div className="loading-state-container">
          <div className="spinner"></div>
          <p>Cargando coordinadores...</p>
        </div>
      ) : filteredCoordinadores.length === 0 ? (
        <div className="empty-state-card" style={{ textAlign: 'center', padding: '3rem 1.5rem' }}>
          <Users size={48} style={{ opacity: 0.3, marginBottom: '1rem' }} />
          <h3>No se encontraron coordinadores</h3>
          <p style={{ color: 'var(--text-muted, #888)', maxWidth: '420px', margin: '0 auto 1.5rem auto' }}>
            {searchTerm || programFilter !== 'ALL' || categoryFilter !== 'ALL' || contractFilter !== 'ALL'
              ? 'No hay registros que coincidan con los filtros aplicados.'
              : 'Aún no se han registrado coordinadores en el sistema. Registra el primero para vincularlo a un programa.'}
          </p>
          <button className="btn-primary" onClick={handleOpenCreate}>
            <Plus size={16} /> Registrar Primer Coordinador
          </button>
        </div>
      ) : (
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(340px, 1fr))', gap: '1.25rem' }}>
          {filteredCoordinadores.map(coord => (
            <div
              key={coord.id}
              className="card-item"
              style={{
                background: '#5f57575d',
                border: '1px solid #ffffffff',
                borderRadius: '12px',
                padding: '1.25rem',
                display: 'flex',
                flexDirection: 'column',
                justifyContent: 'space-between',
                transition: 'all 0.2s ease',
                position: 'relative'
              }}
            >
              <div>
                {/* Header de la tarjeta */}
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: '0.75rem' }}>
                  <div>
                    <h3 style={{ margin: 0, fontSize: '1.15rem', fontWeight: 600, color: '#f4f4f5' }}>{coord.nombre_completo}</h3>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', marginTop: '0.25rem', fontSize: '0.85rem', color: '#a1a1aa' }}>
                      <IdCard size={14} />
                      <span>C.C. / ID: <strong>{coord.identificacion}</strong></span>
                    </div>
                  </div>
                  <span
                    style={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: '0.25rem',
                      padding: '0.25rem 0.6rem',
                      borderRadius: '9999px',
                      fontSize: '0.75rem',
                      fontWeight: 600,
                      background: coord.activo ? 'rgba(16, 185, 129, 0.15)' : 'rgba(239, 68, 68, 0.15)',
                      color: coord.activo ? '#10b981' : '#ef4444'
                    }}
                  >
                    {coord.activo ? <CheckCircle2 size={12} /> : <XCircle size={12} />}
                    {coord.activo ? 'Activo' : 'Inactivo'}
                  </span>
                </div>

                {/* Categoría, Tipo de Contrato y Programa */}
                <div style={{ display: 'flex', gap: '0.4rem', flexWrap: 'wrap', marginBottom: '0.9rem' }}>
                  <span
                    style={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: '0.3rem',
                      background: '#717172ff',
                      border: '1px solid #3f3f46',
                      color: '#e4e4e7',
                      padding: '0.25rem 0.6rem',
                      borderRadius: '6px',
                      fontSize: '0.76rem',
                      fontWeight: 500
                    }}
                    title="Categoría"
                  >
                    <Award size={13} style={{ color: '#a1a1aa' }} />
                    <span>{coord.categoria || 'Auxiliar'}</span>
                  </span>

                  <span
                    style={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: '0.3rem',
                      background: '#27272a',
                      border: '1px solid #3f3f46',
                      color: '#d4d4d8',
                      padding: '0.25rem 0.6rem',
                      borderRadius: '6px',
                      fontSize: '0.76rem',
                      fontWeight: 500
                    }}
                    title="Tipo de Contrato"
                  >
                    <Briefcase size={13} style={{ color: '#a1a1aa' }} />
                    <span>{coord.tipo_contrato || 'Nombrado'}</span>
                  </span>

                  <span
                    style={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: '0.3rem',
                      background: '#202024',
                      border: '1px solid #333338',
                      color: '#a1a1aa',
                      padding: '0.25rem 0.6rem',
                      borderRadius: '6px',
                      fontSize: '0.76rem',
                      fontWeight: 500,
                      maxWidth: '220px',
                      overflow: 'hidden',
                      textOverflow: 'ellipsis',
                      whiteSpace: 'nowrap'
                    }}
                    title={coord.name_program || coord.code_program}
                  >
                    <BookOpen size={13} style={{ color: '#71717a' }} />
                    <span>{coord.name_program || coord.code_program || 'Sin carrera'}</span>
                  </span>
                </div>

                {/* Datos de contacto */}
                <div style={{ display: 'flex', flexDirection: 'column', gap: '0.45rem', fontSize: '0.85rem', color: '#d4d4d8' }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                    <Mail size={14} style={{ color: '#71717a', flexShrink: 0 }} />
                    <span style={{ color: '#71717a' }}>Institucional:</span>
                    <a href={'mailto:' + coord.correo_institucional} style={{ color: '#cbd5e1', textDecoration: 'none', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                      {coord.correo_institucional}
                    </a>
                  </div>

                  {coord.correo && (
                    <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                      <Mail size={14} style={{ color: '#71717a', flexShrink: 0 }} />
                      <span style={{ color: '#71717a' }}>Personal:</span>
                      <a href={'mailto:' + coord.correo} style={{ color: '#a1a1aa', textDecoration: 'none', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                        {coord.correo}
                      </a>
                    </div>
                  )}

                  {coord.telefono && (
                    <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                      <Smartphone size={14} style={{ color: '#71717a', flexShrink: 0 }} />
                      <span style={{ color: '#71717a' }}>Celular:</span>
                      <a href={'tel:' + coord.telefono} style={{ color: '#a1a1aa', textDecoration: 'none' }}>
                        {coord.telefono}
                      </a>
                    </div>
                  )}
                </div>
              </div>

              {/* Botones de acción */}
              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.5rem', marginTop: '1.25rem', paddingTop: '0.75rem', borderTop: '1px solid #27272a' }}>
                <button
                  className="btn-icon"
                  title="Editar coordinador"
                  onClick={() => handleOpenEdit(coord)}
                >
                  <Edit2 size={15} />
                </button>
                <button
                  className="btn-icon btn-icon-danger"
                  title="Eliminar coordinador"
                  onClick={() => setDeletingCoord(coord)}
                >
                  <Trash2 size={15} />
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Modal de Creación / Edición */}
      {isModalOpen && (
        <div className="modal-backdrop">
          <div className="modal-card" style={{ maxWidth: '540px', width: '100%' }}>
            <div className="modal-header">
              <h3>{editingCoord ? 'Editar Coordinador' : 'Nuevo Coordinador'}</h3>
              <button className="btn-close" onClick={() => setIsModalOpen(false)}>×</button>
            </div>

            <form onSubmit={handleSubmit}>
              <div className="modal-body" style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
                <p style={{ margin: 0, fontSize: '0.84rem', color: '#64748b' }}>
                  Seleccione el docente que asumirá la coordinación del programa y su correo institucional de coordinación.
                </p>

                {/* Docente designado */}
                <div className="form-group">
                  <label>Docente designado como Coordinador *</label>
                  <input
                    type="text"
                    placeholder="Buscar docente por nombre, documento o correo..."
                    value={busquedaDocente}
                    onChange={(e) => setBusquedaDocente(e.target.value)}
                    style={{ marginBottom: '0.45rem' }}
                  />
                  {(() => {
                    const sel = formData.docente_id
                      ? docentes.find(d => String(d.id) === String(formData.docente_id))
                      : null
                    const q = busquedaDocente.trim().toLowerCase()
                    const filtrados = q
                      ? docentes.filter(d =>
                          `${d.nombres || ''} ${d.apellidos || ''} ${d.numeroDocumento || d.numero_documento || ''} ${d.correoInstitucional || d.correo_institucional || ''}`
                            .toLowerCase()
                            .includes(q)
                        )
                      : docentes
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
                            background: '#eff6ff',
                            border: '1px solid #93c5fd',
                            borderRadius: '8px',
                            fontSize: '0.82rem',
                            color: '#1e3a8a',
                            marginBottom: '0.45rem'
                          }}>
                            <span>
                              <strong>Seleccionado:</strong> {sel.nombres} {sel.apellidos} — Doc. {sel.numeroDocumento || sel.numero_documento}
                            </span>
                            <button
                              type="button"
                              onClick={() => setFormData({ ...formData, docente_id: '' })}
                              style={{ background: 'none', border: 'none', color: '#1e3a8a', cursor: 'pointer', fontWeight: 700 }}
                              title="Quitar selección"
                            >
                              ✕
                            </button>
                          </div>
                        )}
                        <div style={{
                          maxHeight: '175px',
                          overflowY: 'auto',
                          border: '1px solid #cbd5e1',
                          borderRadius: '8px',
                          backgroundColor: '#ffffff'
                        }}>
                          {visibles.length === 0 ? (
                            <div style={{ padding: '0.7rem', fontSize: '0.82rem', color: '#64748b', textAlign: 'center' }}>
                              No se encontraron docentes{busquedaDocente ? ` para "${busquedaDocente}"` : ''}.
                            </div>
                          ) : (
                            <>
                              {visibles.map(d => {
                                const elegido = String(d.id) === String(formData.docente_id)
                                const docNum = d.numeroDocumento || d.numero_documento || ''
                                return (
                                  <button
                                    key={d.id}
                                    type="button"
                                    onClick={() => setFormData({ ...formData, docente_id: String(d.id) })}
                                    style={{
                                      width: '100%',
                                      display: 'flex',
                                      justifyContent: 'space-between',
                                      alignItems: 'center',
                                      gap: '0.5rem',
                                      padding: '0.48rem 0.7rem',
                                      border: 'none',
                                      borderBottom: '1px solid #f1f5f9',
                                      backgroundColor: elegido ? '#dbeafe' : 'transparent',
                                      color: '#0f172a',
                                      fontSize: '0.81rem',
                                      textAlign: 'left',
                                      cursor: 'pointer'
                                    }}
                                  >
                                    <span><strong>{d.nombres} {d.apellidos}</strong></span>
                                    <span style={{ fontSize: '0.73rem', color: '#475569', flexShrink: 0 }}>
                                      Doc. {docNum}
                                    </span>
                                  </button>
                                )
                              })}
                              {filtrados.length > 40 && (
                                <div style={{ padding: '0.4rem 0.7rem', fontSize: '0.74rem', color: '#64748b', textAlign: 'center', backgroundColor: '#f8fafc' }}>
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
                  <label>Programa Académico Vinculado *</label>
                  <select
                    required
                    value={formData.code_program}
                    onChange={(e) => {
                      const nextCode = e.target.value
                      const progSel = programas.find(p => p.code_program === nextCode)
                      setFormData({
                        ...formData,
                        code_program: nextCode,
                        correo_institucional: progSel?.correo_coordinacion || ''
                      })
                    }}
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
                  const progSel = programas.find(p => p.code_program === formData.code_program)
                  const correoAuto = progSel?.correo_coordinacion || ''
                  return (
                    <div className="form-group">
                      <label>Correo Institucional de Coordinación *</label>
                      <input
                        type="email"
                        required
                        readOnly={Boolean(correoAuto)}
                        placeholder="Ej. coordinacion.sistemas@correounivalle.edu.co"
                        value={correoAuto || formData.correo_institucional}
                        onChange={(e) => setFormData({ ...formData, correo_institucional: e.target.value })}
                        style={correoAuto ? { backgroundColor: '#f1f5f9', color: '#1d4ed8', cursor: 'not-allowed' } : undefined}
                      />
                      <small style={{ fontSize: '0.78rem', color: '#64748b' }}>
                        {correoAuto
                          ? 'Asignado automáticamente según el programa académico.'
                          : 'Este programa aún no tiene correo configurado; ingrésalo aquí o configúralo en Programas.'}
                      </small>
                    </div>
                  )
                })()}

                {/* Activo */}
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem', marginTop: '0.5rem' }}>
                  <input
                    type="checkbox"
                    id="chk-activo"
                    checked={formData.activo}
                    onChange={(e) => setFormData({ ...formData, activo: e.target.checked })}
                    style={{ width: '18px', height: '18px' }}
                  />
                  <label htmlFor="chk-activo" style={{ cursor: 'pointer', fontSize: '0.9rem' }}>
                    Coordinador activo en el sistema
                  </label>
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
                  className="btn-primary"
                  disabled={submitting}
                >
                  {submitting ? 'Guardando...' : (editingCoord ? 'Guardar Cambios' : 'Registrar Coordinador')}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal de confirmación para eliminar */}
      {deletingCoord && (
        <div className="modal-backdrop">
          <div className="modal-card" style={{ maxWidth: '420px' }}>
            <div className="modal-header">
              <h3 style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', color: '#ef4444' }}>
                <AlertTriangle size={20} /> Eliminar Coordinador
              </h3>
              <button className="btn-close" onClick={() => setDeletingCoord(null)}>×</button>
            </div>
            <div className="modal-body">
              <p>
                ¿Estás seguro de que deseas eliminar al coordinador{' '}
                <strong>{deletingCoord.nombre_completo}</strong> (ID: {deletingCoord.identificacion})?
              </p>
            </div>
            <div className="modal-footer">
              <button
                className="btn-secondary"
                onClick={() => setDeletingCoord(null)}
                disabled={submitting}
              >
                Cancelar
              </button>
              <button
                className="btn-danger"
                onClick={handleDelete}
                disabled={submitting}
              >
                {submitting ? 'Eliminando...' : 'Sí, Eliminar'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}