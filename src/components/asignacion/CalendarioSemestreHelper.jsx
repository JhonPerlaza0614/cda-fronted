import React, { useMemo, useState } from 'react'
import { CalendarDays, ChevronDown, ChevronUp, AlertTriangle } from 'lucide-react'

const DIAS = [
  { num: 1, label: 'Lunes', short: 'Lun' },
  { num: 2, label: 'Martes', short: 'Mar' },
  { num: 3, label: 'Miércoles', short: 'Mié' },
  { num: 4, label: 'Jueves', short: 'Jue' },
  { num: 5, label: 'Viernes', short: 'Vie' },
  { num: 6, label: 'Sábado', short: 'Sáb' },
]

const HORA_INICIO_GRID = 7   // 07:00
const HORA_FIN_GRID = 21     // 21:00
const PX_POR_HORA = 44

const PALETA = [
  { bg: '#dbeafe', border: '#3b82f6', text: '#1e3a8a' },
  { bg: '#dcfce7', border: '#22c55e', text: '#14532d' },
  { bg: '#fef3c7', border: '#f59e0b', text: '#78350f' },
  { bg: '#f3e8ff', border: '#a855f7', text: '#581c87' },
  { bg: '#ffe4e6', border: '#f43f5e', text: '#881337' },
  { bg: '#cffafe', border: '#06b6d4', text: '#164e63' },
  { bg: '#e0e7ff', border: '#6366f1', text: '#312e81' },
  { bg: '#ffedd5', border: '#f97316', text: '#7c2d12' },
]

function parseMinutos(horaStr) {
  if (!horaStr) return null
  const partes = String(horaStr).split(':')
  const h = Number(partes[0])
  const m = Number(partes[1] || 0)
  if (!Number.isFinite(h) || !Number.isFinite(m)) return null
  return h * 60 + m
}

function formatHora(h) {
  return `${String(h).padStart(2, '0')}:00`
}

export default function CalendarioSemestreHelper({ semestre, materias = [], programaNombre = '' }) {
  const [abierto, setAbierto] = useState(false)

  const { eventosPorDia, totalBloques, totalCruces } = useMemo(() => {
    const porDia = { 1: [], 2: [], 3: [], 4: [], 5: [], 6: [] }
    const colorPorCurso = new Map()
    let colorIdx = 0

    for (const mat of materias) {
      if (!colorPorCurso.has(mat.codeCourse)) {
        colorPorCurso.set(mat.codeCourse, PALETA[colorIdx % PALETA.length])
        colorIdx++
      }
      const color = colorPorCurso.get(mat.codeCourse)

      const agregarSesion = (diaVal, hi, hf, sufijo = '') => {
        const d = Number(diaVal)
        const ini = parseMinutos(hi)
        const fin = parseMinutos(hf)
        if (!porDia[d] || ini == null || fin == null || fin <= ini) return
        porDia[d].push({
          id: `${mat.clave}${sufijo}`,
          dia: d,
          ini,
          fin,
          horaTexto: `${String(hi).slice(0, 5)}–${String(hf).slice(0, 5)}`,
          codeCourse: mat.codeCourse,
          nameCourse: mat.nameCourse,
          grupo: mat.grupo,
          docente: mat.nombreDocente || 'Sin docente',
          color,
          cruce: false,
        })
      }

      agregarSesion(mat.dia, mat.horaInicio, mat.horaFin, '-1')
      agregarSesion(mat.dia2, mat.horaInicio2, mat.horaFin2, '-2')
    }

    let bloques = 0
    let cruces = 0
    for (const d of Object.keys(porDia)) {
      const lista = porDia[d].sort((a, b) => a.ini - b.ini || a.fin - b.fin)
      bloques += lista.length
      for (let i = 0; i < lista.length; i++) {
        for (let j = i + 1; j < lista.length; j++) {
          if (lista[j].ini < lista[i].fin) {
            lista[i].cruce = true
            lista[j].cruce = true
            cruces++
          }
        }
      }
    }
    return { eventosPorDia: porDia, totalBloques: bloques, totalCruces: cruces }
  }, [materias])

  const horas = useMemo(
    () => Array.from({ length: HORA_FIN_GRID - HORA_INICIO_GRID + 1 }, (_, i) => HORA_INICIO_GRID + i),
    []
  )
  const gridHeight = (HORA_FIN_GRID - HORA_INICIO_GRID) * PX_POR_HORA

  return (
    <div
      style={{
        background: '#ffffff',
        border: '1.5px solid #e2e8f0',
        borderRadius: '12px',
        marginBottom: '1.15rem',
        overflow: 'hidden',
      }}
    >
      <button
        type="button"
        onClick={() => setAbierto((v) => !v)}
        style={{
          width: '100%',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: '0.75rem',
          padding: '0.75rem 1.1rem',
          background: abierto ? '#f8fafc' : '#ffffff',
          border: 'none',
          cursor: 'pointer',
          textAlign: 'left',
          flexWrap: 'wrap',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem', flexWrap: 'wrap' }}>
          <CalendarDays size={18} style={{ color: '#2563eb' }} />
          <strong style={{ fontSize: '0.92rem', color: '#0f172a' }}>
            Horario visual del Semestre {semestre}
            {programaNombre ? ` · ${programaNombre}` : ''}
          </strong>
          <span
            style={{
              fontSize: '0.75rem',
              fontWeight: 600,
              padding: '0.15rem 0.55rem',
              borderRadius: '999px',
              background: '#eff6ff',
              color: '#1d4ed8',
            }}
          >
            {totalBloques} {totalBloques === 1 ? 'bloque programado' : 'bloques programados'}
          </span>
          {totalCruces > 0 && (
            <span
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: '0.25rem',
                fontSize: '0.75rem',
                fontWeight: 700,
                padding: '0.15rem 0.55rem',
                borderRadius: '999px',
                background: '#fef2f2',
                color: '#b91c1c',
                border: '1px solid #fecaca',
              }}
            >
              <AlertTriangle size={12} /> {totalCruces} {totalCruces === 1 ? 'cruce en el semestre' : 'cruces en el semestre'}
            </span>
          )}
        </div>
        <span style={{ display: 'inline-flex', alignItems: 'center', gap: '0.3rem', fontSize: '0.82rem', fontWeight: 600, color: '#475569' }}>
          {abierto ? 'Ocultar calendario' : 'Ver calendario'}
          {abierto ? <ChevronUp size={16} /> : <ChevronDown size={16} />}
        </span>
      </button>

      {abierto && (
        <div style={{ borderTop: '1px solid #e2e8f0', padding: '0.75rem', overflowX: 'auto' }}>
          {totalBloques === 0 ? (
            <p style={{ margin: '0.75rem 0', textAlign: 'center', fontSize: '0.86rem', color: '#64748b' }}>
              Aún no hay materias con horario asignado en el Semestre {semestre}. Al asignar docentes y horarios, aparecerán aquí para evitar cruces entre materias del mismo semestre.
            </p>
          ) : (
            <div style={{ minWidth: '720px' }}>
              {/* Cabecera de días */}
              <div style={{ display: 'grid', gridTemplateColumns: '60px repeat(6, minmax(0, 1fr))', borderBottom: '1px solid #cbd5e1', paddingBottom: '0.4rem', marginBottom: '0.25rem' }}>
                <div style={{ fontSize: '0.72rem', fontWeight: 700, color: '#64748b', textAlign: 'center' }}>HORA</div>
                {DIAS.map((d) => (
                  <div key={d.num} style={{ fontSize: '0.8rem', fontWeight: 700, color: '#1e293b', textAlign: 'center' }}>
                    {d.label}
                  </div>
                ))}
              </div>

              {/* Cuerpo estilo Google Calendar */}
              <div style={{ display: 'grid', gridTemplateColumns: '60px repeat(6, minmax(0, 1fr))', position: 'relative', height: `${gridHeight}px` }}>
                {/* Columna de horas */}
                <div style={{ position: 'relative', borderRight: '1px solid #e2e8f0' }}>
                  {horas.slice(0, -1).map((h, idx) => (
                    <div
                      key={h}
                      style={{
                        position: 'absolute',
                        top: `${idx * PX_POR_HORA}px`,
                        height: `${PX_POR_HORA}px`,
                        width: '100%',
                        fontSize: '0.72rem',
                        fontWeight: 600,
                        color: '#64748b',
                        paddingRight: '6px',
                        textAlign: 'right',
                        boxSizing: 'border-box',
                      }}
                    >
                      {formatHora(h)}
                    </div>
                  ))}
                </div>

                {/* Columnas por día */}
                {DIAS.map((d) => (
                  <div
                    key={d.num}
                    style={{
                      position: 'relative',
                      borderRight: '1px solid #f1f5f9',
                      backgroundImage: `repeating-linear-gradient(to bottom, transparent, transparent ${PX_POR_HORA - 1}px, #f1f5f9 ${PX_POR_HORA - 1}px, #f1f5f9 ${PX_POR_HORA}px)`,
                    }}
                  >
                    {(eventosPorDia[d.num] || []).map((ev) => {
                      const topPx = ((ev.ini - HORA_INICIO_GRID * 60) / 60) * PX_POR_HORA
                      const heightPx = Math.max(22, ((ev.fin - ev.ini) / 60) * PX_POR_HORA - 2)
                      const bg = ev.cruce ? '#fee2e2' : ev.color.bg
                      const border = ev.cruce ? '#dc2626' : ev.color.border
                      const text = ev.cruce ? '#991b1b' : ev.color.text
                      return (
                        <div
                          key={ev.id}
                          title={`${ev.codeCourse} - ${ev.nameCourse} (Gr. ${ev.grupo || '—'})\n${ev.horaTexto}\nDocente: ${ev.docente}${ev.cruce ? '\n⚠ Cruce con otra materia de este semestre' : ''}`}
                          style={{
                            position: 'absolute',
                            top: `${topPx}px`,
                            left: '3px',
                            right: '3px',
                            height: `${heightPx}px`,
                            background: bg,
                            borderLeft: `3.5px solid ${border}`,
                            borderRadius: '6px',
                            padding: '3px 5px',
                            color: text,
                            fontSize: '0.7rem',
                            lineHeight: 1.2,
                            overflow: 'hidden',
                            boxShadow: '0 1px 3px rgba(15, 23, 42, 0.08)',
                            zIndex: ev.cruce ? 3 : 2,
                            boxSizing: 'border-box',
                          }}
                        >
                          <div style={{ fontWeight: 700, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                            {ev.nameCourse}
                          </div>
                          <div style={{ fontSize: '0.66rem', opacity: 0.9, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                            {ev.horaTexto} · Gr.{ev.grupo || '—'}
                          </div>
                        </div>
                      )
                    })}
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  )
}
