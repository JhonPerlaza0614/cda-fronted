import React, { useState, useEffect } from 'react'
import {
    UserCircle,
    Mail,
    IdCard,
    Award,
    Briefcase,
    BookOpen,
    CheckCircle2,
    XCircle,
    Star,
    Shield,
    Phone,
    Smartphone,
    MapPin,
    Pencil
} from 'lucide-react'
import { getMiPerfil, getMiPerfilCoordinador } from '../../services/docenteService'
import { getMiPerfilUsuario, updateMiPerfilUsuario } from '../../services/authService'
import EditarPerfilDocente from './EditarPerfilDocente'

// 1: Administrador, 2: Coordinador, 3: Docente (igual que en el login)
const ROLES = { 1: 'Administrador', 2: 'Coordinador', 3: 'Docente' }
const ROL_ADMIN = 1
const ROL_COORDINADOR = 2
const ROL_DOCENTE = 3

const TIPO_DOCENTE_LABEL = { NOMBRADO: 'Nombrado', OCASIONAL: 'Ocasional', CATEDRA: 'Cátedra', HORA_CATEDRA: 'Hora cátedra' }
const CATEGORIA_LABEL = { AUXILIAR: 'Auxiliar', ASISTENTE: 'Asistente', ASOCIADO: 'Asociado', TITULAR: 'Titular' }

const cardStyle = {
    background: '#ffffff',
    border: '1px solid #cbd5e1',
    borderRadius: '12px',
    padding: '1.5rem'
}

function Row({ icon, label, children }) {
    return (
        <div style={{ display: 'flex', alignItems: 'flex-start', flexWrap: 'wrap', gap: '0.3rem 0.6rem', fontSize: '0.92rem' }}>
            <span style={{ color: '#71717a', display: 'inline-flex', alignItems: 'center', gap: '0.5rem', minWidth: '140px' }}>
                {icon}
                <span>{label}</span>
            </span>
            <span style={{ color: '#27272a', overflowWrap: 'anywhere', flex: '1 1 180px' }}>{children}</span>
        </div>
    )
}

function Badge({ ok, okText, noText }) {
    return (
        <span
            style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: '0.25rem',
                padding: '0.25rem 0.6rem',
                borderRadius: '9999px',
                fontSize: '0.75rem',
                fontWeight: 600,
                background: ok ? 'rgba(16, 185, 129, 0.15)' : 'rgba(239, 68, 68, 0.15)',
                color: ok ? '#059669' : '#dc2626'
            }}
        >
            {ok ? <CheckCircle2 size={12} /> : <XCircle size={12} />}
            {ok ? okText : noText}
        </span>
    )
}

export default function MiPerfilView({ user, onShowToast, onboardingDocente = false, onFinishOnboarding }) {
    const rol = Number(user?.rol)
    const rolNombre = ROLES[rol] || (user?.rolNombre && user?.rolNombre !== 'Usuario' ? user.rolNombre : 'Usuario')
    const esAdmin = rol === ROL_ADMIN
    const esDocente = rol === ROL_DOCENTE
    const esCoordinador = rol === ROL_COORDINADOR

    // Perfil editable del Administrador (tabla usuarios)
    const [adminPerfil, setAdminPerfil] = useState(null)
    const [editandoAdmin, setEditandoAdmin] = useState(false)
    const [adminForm, setAdminForm] = useState({ nombre: '', apellido: '', celular: '', email_personal: '' })
    const [guardandoAdmin, setGuardandoAdmin] = useState(false)

    // Datos adicionales solo para docentes
    const [docente, setDocente] = useState(null)
    const [docenteStatus, setDocenteStatus] = useState('idle') // idle | loading | ok | notfound | error
    const [editando, setEditando] = useState(false)

    // Datos adicionales solo para coordinadores
    const [coordinador, setCoordinador] = useState(null)
    const [coordStatus, setCoordStatus] = useState('idle') // idle | loading | ok | notfound | error

    useEffect(() => {
        if (!esAdmin || !user?.email) return
        let cancelled = false
        getMiPerfilUsuario()
            .then((data) => {
                if (cancelled) return
                setAdminPerfil(data)
                setAdminForm({
                    nombre: data.nombre || '',
                    apellido: data.apellido || '',
                    celular: data.celular || '',
                    email_personal: data.email_personal || ''
                })
            })
            .catch(() => {})
        return () => { cancelled = true }
    }, [esAdmin, user?.email])

    const handleGuardarAdmin = async (e) => {
        e.preventDefault()
        if (!adminForm.nombre.trim() || !adminForm.apellido.trim()) {
            onShowToast?.('Nombres y apellidos son obligatorios', 'error')
            return
        }
        if (!adminForm.celular.trim()) {
            onShowToast?.('El celular es obligatorio', 'error')
            return
        }
        if (!/^3[0-9]{9}$/.test(adminForm.celular.trim())) {
            onShowToast?.('El celular debe tener 10 dígitos y empezar por 3', 'error')
            return
        }
        setGuardandoAdmin(true)
        try {
            const actualizado = await updateMiPerfilUsuario({
                nombre: adminForm.nombre.trim(),
                apellido: adminForm.apellido.trim(),
                celular: adminForm.celular.trim(),
                email_personal: adminForm.email_personal.trim()
            })
            setAdminPerfil(actualizado)
            setEditandoAdmin(false)
            onShowToast?.('Perfil de administrador actualizado correctamente', 'success')
        } catch (err) {
            onShowToast?.(err.message || 'No se pudo actualizar el perfil', 'error')
        } finally {
            setGuardandoAdmin(false)
        }
    }

    useEffect(() => {
        if (!esCoordinador || !user?.email) {
            setCoordStatus('idle')
            return
        }
        let cancelled = false
        setCoordStatus('loading')

        getMiPerfilCoordinador(user.email)
            .then((data) => {
                if (cancelled) return
                setCoordinador(data)
                setCoordStatus('ok')
            })
            .catch((err) => {
                if (cancelled) return
                if (err.status === 404) {
                    setCoordStatus('notfound')
                } else {
                    setCoordStatus('error')
                    onShowToast?.('No se pudo cargar tu perfil de coordinador', 'error')
                }
            })

        return () => {
            cancelled = true
        }
    }, [esCoordinador, user?.email])

    useEffect(() => {
        if (!esDocente || !user?.email) {
            setDocenteStatus('idle')
            return
        }
        let cancelled = false
        setDocenteStatus('loading')

        getMiPerfil()
            .then((data) => {
                if (cancelled) return
                setDocente(data)
                setDocenteStatus('ok')
            })
            .catch((err) => {
                if (cancelled) return
                if (err.status === 404) {
                    setDocenteStatus('notfound')
                } else {
                    setDocenteStatus('error')
                    onShowToast?.('No se pudo cargar tu perfil de docente', 'error')
                }
            })

        return () => {
            cancelled = true
        }
    }, [esDocente, user?.email])

    const handleContactoGuardado = (actualizado) => {
        setDocente(actualizado)
        setEditando(false)
        if (onboardingDocente && onFinishOnboarding) {
            onFinishOnboarding()
        }
    }

    useEffect(() => {
        if (onboardingDocente && esDocente && docenteStatus === 'ok' && docente) {
            setEditando(true)
        }
    }, [onboardingDocente, esDocente, docenteStatus, docente])

    if (!user) {
        return (
            <div className="view-container">
                <div className="empty-state-card" style={{ textAlign: 'center', padding: '3rem 1.5rem' }}>
                    <UserCircle size={48} style={{ opacity: 0.3, marginBottom: '1rem' }} />
                    <h3>No hay una sesión activa</h3>
                    <p style={{ color: '#888' }}>Vuelve a iniciar sesión para ver tu perfil.</p>
                </div>
            </div>
        )
    }

    const nombreMostrar = adminPerfil?.nombre ?? user.nombre ?? ''
    const apellidoMostrar = adminPerfil?.apellido ?? user.apellido ?? ''
    const nombreCompleto = `${nombreMostrar} ${apellidoMostrar}`.trim() || 'Usuario'
    const tieneEvaluacion = docente && docente.evaluacion_valor !== null && docente.evaluacion_valor !== undefined

    return (
        <div className="view-container">
            <div className="view-header">
                <div>
                    <h1 className="view-title flex-align-center" style={{ gap: '0.75rem' }}>
                        <UserCircle size={28} className="text-primary" />
                        Mi perfil
                    </h1>
                    <p className="view-subtitle">
                        {esDocente
                            ? 'Información de tu cuenta. Puedes editar tus escuelas, correo personal, teléfono fijo, celular y dirección.'
                            : esAdmin
                                ? 'Información de tu cuenta de administrador. Puedes editar tus datos personales y de contacto.'
                                : 'Información de tu cuenta (solo lectura)'}
                    </p>
                </div>
            </div>

            {onboardingDocente && esDocente && (
                <div
                    role="status"
                    style={{
                        background: 'linear-gradient(135deg, #eff6ff 0%, #dbeafe 100%)',
                        border: '1.5px solid #93c5fd',
                        borderRadius: '12px',
                        padding: '1.1rem 1.35rem',
                        marginBottom: '1.25rem',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        gap: '1rem',
                        flexWrap: 'wrap',
                    }}
                >
                    <div>
                        <h3 style={{ margin: '0 0 0.25rem 0', fontSize: '1.05rem', color: '#1e3a8a' }}>
                            Primero terminemos de configurar tu perfil
                        </h3>
                        <p style={{ margin: 0, fontSize: '0.88rem', color: '#1e40af' }}>
                            Por favor completa tu <strong>celular</strong> y las <strong>escuelas (unidades académicas)</strong> a las que perteneces para continuar. También puedes agregar opcionalmente tu dirección y correo personal.
                        </p>
                    </div>
                    {onFinishOnboarding && (
                        <button
                            type="button"
                            className="btn-secondary btn-sm"
                            onClick={onFinishOnboarding}
                        >
                            Hacerlo más tarde
                        </button>
                    )}
                </div>
            )}

            {/* Datos generales del usuario con sesión */}
            <div style={cardStyle}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: '1rem', flexWrap: 'wrap', marginBottom: '1rem' }}>
                    <h2 style={{ margin: 0, fontSize: '1.4rem', color: '#18181b' }}>{nombreCompleto}</h2>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem', flexWrap: 'wrap' }}>
                        <span
                            style={{
                                display: 'inline-flex',
                                alignItems: 'center',
                                gap: '0.3rem',
                                padding: '0.25rem 0.7rem',
                                borderRadius: '9999px',
                                fontSize: '0.78rem',
                                fontWeight: 600,
                                background: '#eff6ff',
                                color: '#1d4ed8',
                                border: '1px solid #bfdbfe'
                            }}
                        >
                            <Shield size={12} />
                            {rolNombre}
                        </span>
                        {esAdmin && !editandoAdmin && (
                            <button
                                type="button"
                                className="btn-primary btn-sm flex-align-center"
                                style={{ gap: '0.35rem' }}
                                onClick={() => {
                                    setAdminForm({
                                        nombre: nombreMostrar,
                                        apellido: apellidoMostrar,
                                        celular: adminPerfil?.celular || '',
                                        email_personal: adminPerfil?.email_personal || ''
                                    })
                                    setEditandoAdmin(true)
                                }}
                            >
                                <Pencil size={14} />
                                Editar perfil
                            </button>
                        )}
                    </div>
                </div>

                {esAdmin && editandoAdmin ? (
                    <form onSubmit={handleGuardarAdmin} style={{ display: 'grid', gap: '0.9rem', maxWidth: '560px' }}>
                        <div className="form-group" style={{ margin: 0 }}>
                            <label>Nombres *</label>
                            <input
                                type="text"
                                required
                                maxLength={150}
                                placeholder="Ej: Juan Pablo"
                                value={adminForm.nombre}
                                onChange={(e) => setAdminForm(prev => ({ ...prev, nombre: e.target.value }))}
                            />
                        </div>
                        <div className="form-group" style={{ margin: 0 }}>
                            <label>Apellidos *</label>
                            <input
                                type="text"
                                required
                                maxLength={150}
                                placeholder="Ej: Ramírez Caracas"
                                value={adminForm.apellido}
                                onChange={(e) => setAdminForm(prev => ({ ...prev, apellido: e.target.value }))}
                            />
                        </div>
                        <div className="form-group" style={{ margin: 0 }}>
                            <label>Celular *</label>
                            <input
                                type="tel"
                                inputMode="numeric"
                                required
                                maxLength={10}
                                placeholder="Ej: 3001234567"
                                value={adminForm.celular}
                                onChange={(e) => setAdminForm(prev => ({ ...prev, celular: e.target.value.replace(/\D/g, '').slice(0, 10) }))}
                            />
                        </div>
                        <div className="form-group" style={{ margin: 0 }}>
                            <label>Correo personal (opcional)</label>
                            <input
                                type="email"
                                maxLength={150}
                                placeholder="Ej: correo.personal@gmail.com"
                                value={adminForm.email_personal}
                                onChange={(e) => setAdminForm(prev => ({ ...prev, email_personal: e.target.value }))}
                            />
                        </div>
                        <div style={{ display: 'flex', gap: '0.6rem', justifyContent: 'flex-end' }}>
                            <button type="button" className="btn-secondary btn-sm" onClick={() => setEditandoAdmin(false)} disabled={guardandoAdmin}>
                                Cancelar
                            </button>
                            <button type="submit" className="btn-primary btn-sm" disabled={guardandoAdmin}>
                                {guardandoAdmin ? 'Guardando...' : 'Guardar cambios'}
                            </button>
                        </div>
                    </form>
                ) : (
                    <div style={{ display: 'flex', flexDirection: 'column', gap: '0.7rem' }}>
                        <Row icon={<UserCircle size={15} />} label="Nombres">{nombreMostrar || '—'}</Row>
                        <Row icon={<UserCircle size={15} />} label="Apellidos">{apellidoMostrar || '—'}</Row>
                        <Row icon={<Mail size={15} />} label="Correo Institucional">{user.email || '—'}</Row>
                        {esAdmin && (
                            <>
                                <Row icon={<Smartphone size={15} />} label="Celular">{adminPerfil?.celular || '—'}</Row>
                                <Row icon={<Mail size={15} />} label="Correo personal">{adminPerfil?.email_personal || '—'}</Row>
                            </>
                        )}
                        <Row icon={<Shield size={15} />} label="Rol">{rolNombre}</Row>
                    </div>
                )}
            </div>

            {/* Perfil de coordinador: solo si el usuario tiene rol Coordinador */}
            {esCoordinador && (
                <div style={{ ...cardStyle, marginTop: '1.25rem' }}>
                    <h3 style={{ margin: '0 0 1rem 0', fontSize: '1.1rem', color: '#18181b' }}>Perfil de coordinador</h3>

                    {coordStatus === 'loading' && (
                        <div className="loading-state-container">
                            <div className="spinner"></div>
                            <p>Cargando perfil de coordinador...</p>
                        </div>
                    )}

                    {coordStatus === 'notfound' && (
                        <p style={{ margin: 0, color: '#52525b' }}>
                            Aún no tienes un perfil de coordinador registrado. Comunícate con el administrador para que lo cree.
                        </p>
                    )}

                    {coordStatus === 'error' && (
                        <p style={{ margin: 0, color: '#52525b' }}>
                            No se pudo cargar tu perfil de coordinador. Intenta de nuevo más tarde.
                        </p>
                    )}

                    {coordStatus === 'ok' && coordinador && (
                        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.7rem' }}>
                            <div>
                                <Badge ok={coordinador.activo !== false} okText="Activo" noText="Inactivo" />
                            </div>
                            <Row icon={<IdCard size={15} />} label="N. Documento">{coordinador.identificacion}</Row>
                            <Row icon={<Mail size={15} />} label="Correo institucional">{coordinador.correo_institucional}</Row>
                            {coordinador.correo && <Row icon={<Mail size={15} />} label="Correo personal">{coordinador.correo}</Row>}
                            {coordinador.telefono && <Row icon={<Phone size={15} />} label="Teléfono">{coordinador.telefono}</Row>}
                            <Row icon={<Award size={15} />} label="Categoría">{coordinador.categoria || 'No asignada'}</Row>
                            <Row icon={<Briefcase size={15} />} label="Tipo de contrato">{coordinador.tipo_contrato || 'No asignado'}</Row>
                            <Row icon={<BookOpen size={15} />} label="Malla / Programa">
                                {coordinador.code_program && coordinador.name_program
                                    ? `${coordinador.code_program} — ${coordinador.name_program}`
                                    : (coordinador.name_program || coordinador.code_program || 'Sin programa asignado')}
                            </Row>
                        </div>
                    )}
                </div>
            )}

            {/* Perfil de docente: solo si el usuario tiene rol Docente */}
            {esDocente && (
                <div style={{ ...cardStyle, marginTop: '1.25rem' }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '1rem', flexWrap: 'wrap', marginBottom: '1rem' }}>
                        <h3 style={{ margin: 0, fontSize: '1.1rem', color: '#18181b' }}>
                            {editando ? 'Editar perfil' : 'Perfil de docente'}
                        </h3>
                        {docenteStatus === 'ok' && docente && !editando && (
                            <button
                                type="button"
                                className="btn-primary btn-sm flex-align-center"
                                style={{ gap: '0.35rem' }}
                                onClick={() => setEditando(true)}
                            >
                                <Pencil size={15} />
                                Editar perfil
                            </button>
                        )}
                    </div>

                    {docenteStatus === 'ok' && docente && editando && (
                        <EditarPerfilDocente
                            docente={docente}
                            onCancel={() => setEditando(false)}
                            onSaved={handleContactoGuardado}
                            onShowToast={onShowToast}
                        />
                    )}

                    {docenteStatus === 'loading' && (
                        <div className="loading-state-container">
                            <div className="spinner"></div>
                            <p>Cargando perfil de docente...</p>
                        </div>
                    )}

                    {docenteStatus === 'notfound' && (
                        <p style={{ margin: 0, color: '#52525b' }}>
                            Aún no tienes un perfil de docente registrado. Comunícate con el administrador para que lo cree.
                        </p>
                    )}

                    {docenteStatus === 'error' && (
                        <p style={{ margin: 0, color: '#52525b' }}>
                            No se pudo cargar tu perfil de docente. Intenta de nuevo más tarde.
                        </p>
                    )}

                    {docenteStatus === 'ok' && docente && !editando && (
                        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.7rem' }}>
                            <div>
                                <Badge ok={docente.estado} okText="Activo" noText="Inactivo" />
                            </div>
                            <Row icon={<IdCard size={15} />} label="Código">{docente.codigo}</Row>
                            <Row icon={<IdCard size={15} />} label="N. Documento">
                                {docente.numero_documento}
                            </Row>
                            <Row icon={<Mail size={15} />} label="Correo personal">{docente.correo_personal || '—'}</Row>
                            <Row icon={<Phone size={15} />} label="Teléfono fijo">{docente.telefono || '—'}</Row>
                            <Row icon={<Smartphone size={15} />} label="Celular">{docente.celular || '—'}</Row>
                            <Row icon={<MapPin size={15} />} label="Dirección">{docente.direccion || 'Sin registrar'}</Row>
                            <Row icon={<Briefcase size={15} />} label="Tipo de docente">
                                {TIPO_DOCENTE_LABEL[docente.tipo_docente] || docente.tipo_docente}
                            </Row>
                            <Row icon={<Award size={15} />} label="Categoría">
                                {CATEGORIA_LABEL[docente.categoria] || docente.categoria}
                            </Row>
                            <Row icon={<BookOpen size={15} />} label="Escuelas">
                                {Array.isArray(docente.escuelas) && docente.escuelas.length > 0
                                    ? docente.escuelas.map((e) => `${e.codigo} - ${e.nombre}`).join(', ')
                                    : 'Sin escuelas asignadas'}
                            </Row>
                            <Row icon={<Star size={15} />} label="Evaluación">
                                {tieneEvaluacion ? (
                                    <>
                                        {docente.evaluacion_valor}
                                        {docente.evaluacion_periodo && (
                                            <span style={{ color: '#52525b' }}> (periodo {docente.evaluacion_periodo})</span>
                                        )}
                                    </>
                                ) : (
                                    <span style={{ color: '#52525b' }}>Sin evaluación registrada</span>
                                )}
                            </Row>
                        </div>
                    )}
                </div>
            )}
        </div>
    )
}