import React, { useState, useEffect, useCallback, useRef, lazy, Suspense } from 'react'
import Navbar from './components/layout/Navbar'
import Toast from './components/layout/Toast'
import {
  getProgramas,
  getAsignaturas,
  getAllPensum,
  getPeriodos,
  checkDatabaseHealth
} from './services/academicService'
import { getMiPerfil, getMiPerfilCoordinador } from './services/docenteService'
import { AlertCircle, Database, RefreshCw } from 'lucide-react'
import './App.css'

// Carga diferida por módulo (code-splitting) para reducir drásticamente el bundle inicial
const PensumView = lazy(() => import('./components/pensum/PensumView'))
const ProgramasView = lazy(() => import('./components/programas/ProgramasView'))
const ProgramasCoordinadoresView = lazy(() => import('./components/programas/ProgramasCoordinadoresView'))
const AsignaturasView = lazy(() => import('./components/asignaturas/AsignaturasView'))
const AsociacionesDocentesView = lazy(() => import('./components/asociaciones/AsociacionesDocentesView'))
const BitacoraView = lazy(() => import('./components/bitacora/BitacoraView'))
const PlantillaView = lazy(() => import('./components/plantilla/PlantillaView'))
const PeriodosView = lazy(() => import('./components/periodos/PeriodosView'))
const ProgramacionCohortesView = lazy(() => import('./components/programacion/ProgramacionCohortesView'))
const AsignacionDocenteView = lazy(() => import('./components/asignacion/AsignacionDocenteView'))
const DedicatedInProgressView = lazy(() => import('./components/layout/DedicatedInProgressView'))
const MiPerfilView = lazy(() => import('./components/perfil/MiPerfilView'))
const DisponibilidadView = lazy(() => import('./components/disponibilidad/DisponibilidadView'))
const MisCursosView = lazy(() => import('./components/misCursos/MisCursosView'))
const SqlSetupModal = lazy(() => import('./components/layout/SqlSetupModal'))

// Si el backend ya trae nombre y créditos (lo normal) no se vuelve a cruzar nada en el navegador;
// solo se completa cuando la fila viene del fallback de Supabase sin esos campos.
const withCourseInfo = (item, asigMap) => {
  if (item.name_course && item.credits !== undefined && item.credits !== null) return item
  const asig = asigMap.get(item.code_course)
  return {
    ...item,
    name_course: item.name_course || asig?.name_course || item.code_course,
    credits: item.credits ?? asig?.credits ?? 0,
  }
}

export default function App({ user, onLogout }) {
  const rol = Number(user?.rol ?? 1) // 1: Admin, 2: Coordinador, 3: Docente
  const isAdmin = rol === 1
  const isCoordinador = rol === 2
  const isDocente = rol === 3
  const canSeeAcademicData = isAdmin || isCoordinador

  // Todos los roles ingresan primero a la pantalla de bienvenida "Bienvenido a CDA"
  const [activeTab, setActiveTab] = useState('inicio')

  const [programas, setProgramas] = useState([])
  const [asignaturas, setAsignaturas] = useState([])
  const [pensumList, setPensumList] = useState([])
  const [selectedProgramCode, setSelectedProgramCode] = useState('')
  const [coordinadorPerfil, setCoordinadorPerfil] = useState(null)
  const [periodoActivo, setPeriodoActivo] = useState(null)
  // HU-037: programa a editar al llegar a «Programas» desde «Programas y coordinadores»
  const [programaCoordinadorCode, setProgramaCoordinadorCode] = useState(null)
  // Docente seleccionado desde Plantilla para el registro administrativo de disponibilidad.
  const [docenteDisponibilidadSeleccionado, setDocenteDisponibilidadSeleccionado] = useState(null)
  // Onboarding docente: si le faltan celular, dirección, escuelas o correo personal al ingresar
  const [onboardingDocente, setOnboardingDocente] = useState(false)

  const [loading, setLoading] = useState(!isDocente)
  const [initialError, setInitialError] = useState(null)
  const [isConnected, setIsConnected] = useState(true)
  const [isSqlModalOpen, setIsSqlModalOpen] = useState(false)
  const [toast, setToast] = useState(null)

  const showToast = useCallback((message, type = 'info') => {
    setToast({ message, type })
  }, [])

  // Evita que una carga lenta pise a una más reciente
  const loadSeq = useRef(0)

  // Carga global de datos desde Backend / Supabase
  const loadData = useCallback(async (isSilent = false) => {
    if (isDocente) {
      setLoading(false)
      return
    }

    const seq = ++loadSeq.current
    if (!isSilent) setLoading(true)
    setInitialError(null)

    // El health check corre en paralelo: ya no retrasa la carga de datos
    checkDatabaseHealth()
      .then(h => { if (seq === loadSeq.current) setIsConnected(h.connected) })
      .catch(() => { if (seq === loadSeq.current) setIsConnected(false) })

    try {
      // Cargar catálogo completo de asignaturas (8k+ filas) sin bloquear el primer pintado
      if (canSeeAcademicData) {
        getAsignaturas()
          .then((asigs) => {
            if (seq !== loadSeq.current) return
            setAsignaturas(asigs)
            const asigMap = new Map(asigs.map(a => [a.code_course, a]))
            setPensumList(prev => prev.map(item => withCourseInfo(item, asigMap)))
          })
          .catch(err => console.warn('Error al cargar asignaturas en segundo plano:', err))
      }

      const [progs, pensum, coordData, periodos] = await Promise.all([
        canSeeAcademicData ? getProgramas() : Promise.resolve([]),
        canSeeAcademicData ? getAllPensum() : Promise.resolve([]),
        isCoordinador && user?.email
          ? getMiPerfilCoordinador(user.email).catch(() => null)
          : Promise.resolve(null),
        canSeeAcademicData ? getPeriodos().catch(() => []) : Promise.resolve([])
      ])
      if (seq !== loadSeq.current) return

      setProgramas(progs)
      setPensumList(pensum)
      const listaP = Array.isArray(periodos) ? periodos : []
      setPeriodoActivo(listaP.find(p => p.vigente || p.estado === 'VIGENTE') || null)

      if (isCoordinador) {
        setCoordinadorPerfil(coordData)
        if (coordData?.code_program) {
          setSelectedProgramCode(coordData.code_program)
        } else {
          setSelectedProgramCode('')
        }
      } else if (progs.length > 0) {
        // Si no hay programa seleccionado (o ya no existe), seleccionar el primero
        setSelectedProgramCode(prev =>
          progs.some(p => p.code_program === prev) ? prev : progs[0].code_program
        )
      }
    } catch (err) {
      if (seq !== loadSeq.current) return
      console.error('Error al cargar datos:', err)
      setInitialError(err.message || 'No fue posible cargar la información académica')
    } finally {
      if (seq === loadSeq.current && !isSilent) setLoading(false)
    }
  }, [canSeeAcademicData, isCoordinador, isDocente, user?.email])

  useEffect(() => {
    loadData()
  }, [loadData])

  // Si ingresa un docente con perfil incompleto (sin celular o sin escuelas), lo guiamos a completarlo
  useEffect(() => {
    if (!isDocente) {
      setOnboardingDocente(false)
      return
    }
    let cancelled = false
    getMiPerfil()
      .then((perfil) => {
        if (cancelled || !perfil) return
        const faltanEscuelas = !Array.isArray(perfil.escuelas) || perfil.escuelas.length === 0
        const incompleto =
          !String(perfil.celular || '').trim() ||
          faltanEscuelas
        if (incompleto) {
          setOnboardingDocente(true)
          setActiveTab('mi-perfil')
        } else {
          setOnboardingDocente(false)
        }
      })
      .catch(() => { })
    return () => { cancelled = true }
  }, [isDocente, user?.email])

  const handleGestionarCoordinador = (code) => {
    setProgramaCoordinadorCode(code)
    setActiveTab('programas')
  }

  const handleSelectProgramForPensum = (code) => {
    setSelectedProgramCode(code)
    setActiveTab('pensum')
  }

  const handleRegistrarDisponibilidad = (docente) => {
    if (!isAdmin || !docente?.id) return
    setDocenteDisponibilidadSeleccionado({
      id: Number(docente.id),
      nombre: docente.nombre || 'Docente seleccionado',
    })
    setActiveTab('disponibilidad_admin')
  }

  const handleVolverAPlantilla = () => {
    setDocenteDisponibilidadSeleccionado(null)
    setActiveTab('plantilla')
  }

  const handleDisponibilidadGuardada = (message) => {
    setDocenteDisponibilidadSeleccionado(null)
    setActiveTab('plantilla')
    showToast(message || 'Disponibilidad registrada correctamente.', 'success')
  }

  const coordinadorProgramCode = coordinadorPerfil?.code_program || null
  const programasParaPensum = isCoordinador
    ? (coordinadorProgramCode ? programas.filter(p => p.code_program === coordinadorProgramCode) : [])
    : programas

  return (
    <div className="app-layout">
      {/* Barra superior de navegación */}
      <Navbar
        activeTab={activeTab === 'disponibilidad_admin' ? 'plantilla' : activeTab}
        setActiveTab={setActiveTab}
        onOpenSqlModal={() => setIsSqlModalOpen(true)}
        isConnected={isConnected}
        user={user}
        onLogout={onLogout}
      />

      {/* Alerta si ocurre un error de RLS o configuración */}
      {initialError && !isDocente && (
        <div className="system-alert-banner">
          <div className="alert-content">
            <AlertCircle size={20} className="text-warning" />
            <div>
              <strong>Aviso de carga académica:</strong> {initialError}
              <p className="alert-hint">
                El inicio de sesión puede funcionar aunque falle una consulta académica. Revisa el backend y las migraciones si el problema persiste.
              </p>
            </div>
          </div>
          <div className="alert-actions">
            <button className="btn-secondary btn-sm" onClick={() => setIsSqlModalOpen(true)}>
              <Database size={14} /> Ver Script SQL y Triggers
            </button>
            <button className="btn-primary btn-sm" onClick={() => loadData()}>
              <RefreshCw size={14} /> Reintentar
            </button>
          </div>
        </div>
      )}

      {/* Contenido principal */}
      <main className="main-content">
        {loading ? (
          <div className="loading-state-container">
            <div className="spinner"></div>
            <p>Conectando con el sistema y cargando mallas curriculares...</p>
          </div>
        ) : (
          <Suspense fallback={
            <div className="loading-state-container">
              <div className="spinner"></div>
              <p>Cargando módulo...</p>
            </div>
          }>
            {/* Pantalla de bienvenida institucional "Bienvenido a CDA" */}
            {(activeTab === 'inicio' || activeTab === 'docente_portal' || activeTab === 'coordinador_portal') && (
              <DedicatedInProgressView
                user={user}
                coordinadorPerfil={coordinadorPerfil}
                onNavigate={setActiveTab}
                onLogout={onLogout}
              />
            )}

            {/* Disponibilidad docente: visible únicamente para el rol docente */}
            {isDocente && activeTab === 'disponibilidad' && <DisponibilidadView />}

            {/* Mis cursos asignados: solo el rol docente */}
            {isDocente && activeTab === 'mis_cursos' && <MisCursosView onShowToast={showToast} />}

            {/* Registro administrativo: usa docentes.id del perfil seleccionado en Plantilla. */}
            {isAdmin && activeTab === 'disponibilidad_admin' && docenteDisponibilidadSeleccionado && (
              <DisponibilidadView
                key={docenteDisponibilidadSeleccionado.id}
                docenteId={docenteDisponibilidadSeleccionado.id}
                docenteNombre={docenteDisponibilidadSeleccionado.nombre}
                onBack={handleVolverAPlantilla}
                onSaved={handleDisponibilidadGuardada}
              />
            )}

            {/* Períodos Académicos (Resolución de Calendario) */}
            {activeTab === 'periodos' && (
              <PeriodosView user={user} onShowToast={showToast} />
            )}

            {/* Oferta de Cohortes y Programación Académica (HU-042, HU-043, HU-045) */}
            {(isAdmin || isCoordinador) && activeTab === 'programacion_cohortes' && (
              <ProgramacionCohortesView
                onShowToast={showToast}
                user={user}
                coordinadorPerfil={coordinadorPerfil}
                onNavigateToPeriodos={() => setActiveTab('periodos')}
              />
            )}

            {/* Malla Curricular */}
            {activeTab === 'pensum' && (
              <PensumView
                programas={programasParaPensum}
                asignaturas={asignaturas}
                selectedProgramCode={isCoordinador ? (coordinadorProgramCode || '') : selectedProgramCode}
                setSelectedProgramCode={isCoordinador ? () => { } : setSelectedProgramCode}
                pensumList={pensumList}
                onRefresh={() => loadData(true)}
                onShowToast={showToast}
                onNavigateToAsignaturas={() => setActiveTab('asignaturas')}
                onNavigateToProgramas={() => setActiveTab('programas')}
                canEdit={!isCoordinador}
                isProgramLocked={isCoordinador}
              />
            )}

            {/* Programas */}
            {activeTab === 'programas' && (
              <ProgramasView
                programas={isCoordinador ? programasParaPensum : programas}
                pensumList={pensumList}
                onRefresh={() => loadData(true)}
                onShowToast={showToast}
                onSelectProgramForPensum={handleSelectProgramForPensum}
                canAssignCoordinator={isAdmin}
                initialEditCode={programaCoordinadorCode}
                onInitialEditHandled={() => setProgramaCoordinadorCode(null)}
              />
            )}

            {/* Programas y coordinadores (HU-037): solo administrador */}
            {isAdmin && activeTab === 'programas_coordinadores' && (
              <ProgramasCoordinadoresView
                onGestionarCoordinador={handleGestionarCoordinador}
                onShowToast={showToast}
                onRefresh={() => loadData(true)}
              />
            )}

            {/* Asignación y Designación Docente */}
            {activeTab === 'asignacion_docente' && (
              <AsignacionDocenteView
                user={user}
                isAdmin={isAdmin}
                isCoordinador={isCoordinador}
                coordinadorPerfil={coordinadorPerfil}
                programas={isCoordinador ? programasParaPensum : programas}
                programasTodos={programas}
                pensumList={pensumList}
                periodoActivoProp={periodoActivo}
                onShowToast={showToast}
                onNavigateToPeriodos={() => setActiveTab('periodos')}
              />
            )}

            {/* Banco de Asignaturas: solo administrador */}
            {isAdmin && activeTab === 'asignaturas' && (
              <AsignaturasView
                asignaturas={asignaturas}
                programas={programas}
                pensumList={pensumList}
                onRefresh={() => loadData(true)}
                onShowToast={showToast}
              />
            )}

            {/* Asociaciones docentes (HU-049): solo administrador */}
            {isAdmin && activeTab === 'asociaciones' && (
              <AsociacionesDocentesView onShowToast={showToast} />
            )}

            {/* Bitácora (HU-058): solo administrador, solo lectura */}
            {isAdmin && activeTab === 'bitacora' && <BitacoraView />}

            {/* Plantilla Administrativa */}
            {(activeTab === 'plantilla' || activeTab === 'coordinadores') && (
              <PlantillaView
                programas={programas}
                onShowToast={showToast}
                isAdmin={isAdmin}
                onRegistrarDisponibilidad={isAdmin ? handleRegistrarDisponibilidad : undefined}
              />
            )}

            {/* Mi Perfil */}
            {activeTab === 'mi-perfil' && (
              <MiPerfilView
                user={user}
                onShowToast={showToast}
                onboardingDocente={onboardingDocente}
                onFinishOnboarding={() => {
                  setOnboardingDocente(false)
                  setActiveTab('inicio')
                }}
              />
            )}
          </Suspense>
        )}
      </main>

      <footer className="app-footer">
        <div className="app-footer-inner">
          <div className="app-footer-brand">
            <img
              src={`${import.meta.env.BASE_URL}univalle-logo.svg`}
              alt="Universidad del Valle"
              className="app-footer-logo"
            />
            <span>Universidad del Valle · Sede Palmira — Coordinación y Disponibilidad Académica (CDA)</span>
          </div>
          <div className="app-footer-credits">
            Desarrollado por <strong>Roses Corp.</strong> · &copy; {new Date().getFullYear()}
          </div>
        </div>
      </footer>

      {/* Modal de Configuración SQL */}
      {isSqlModalOpen && (
        <Suspense fallback={null}>
          <SqlSetupModal
            isOpen={isSqlModalOpen}
            onClose={() => setIsSqlModalOpen(false)}
            onRefreshData={() => loadData(true)}
          />
        </Suspense>
      )}

      {/* Notificaciones flotantes (Toast) */}
      {toast && (
        <Toast
          message={toast.message}
          type={toast.type}
          onClose={() => setToast(null)}
        />
      )}
    </div>
  )
}
