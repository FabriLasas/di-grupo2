import { useState } from 'react'
import { MenuAdmin } from '../admin/MenuAdmin.jsx'
import { ScheduleAdmin } from '../admin/ScheduleAdmin.jsx'
import { StaffAdmin } from '../admin/StaffAdmin.jsx'
import { SalesAdmin } from '../admin/SalesAdmin.jsx'

const SECTIONS = [
  { id: 'menu', label: 'Menú', hint: 'Los cambios se ven en la web apenas guardás.' },
  { id: 'horario', label: 'Horario', hint: 'Cuándo la web toma pedidos.' },
  { id: 'personal', label: 'Personal', hint: 'Quién puede entrar a esta app.' },
  { id: 'ventas', label: 'Ventas', hint: 'La jornada va de 6:00 a 6:00 del día siguiente.' },
]

/** Pestaña "Administración": solo la ve el admin. */
export function AdminScreen({ me, onToast }) {
  const [section, setSection] = useState('menu')
  const current = SECTIONS.find((s) => s.id === section)
  return (
    <div className="adm">
      <nav className="adm-sub" aria-label="Administración" role="tablist">
        {SECTIONS.map((s) => (
          <button key={s.id} type="button" role="tab" aria-selected={section === s.id} onClick={() => setSection(s.id)}>{s.label}</button>
        ))}
        <span className="adm-hint">{current.hint}</span>
      </nav>
      {section === 'menu' && <MenuAdmin onToast={onToast} />}
      {section === 'horario' && <ScheduleAdmin onToast={onToast} />}
      {section === 'personal' && <StaffAdmin me={me} onToast={onToast} />}
      {section === 'ventas' && <SalesAdmin />}
    </div>
  )
}
