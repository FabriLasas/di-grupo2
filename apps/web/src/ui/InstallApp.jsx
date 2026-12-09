import { useEffect, useState } from 'react'
import { installState, onInstallChange, promptInstall } from '../lib/install.js'

function useInstallState() {
  const [state, setState] = useState(installState)
  useEffect(() => onInstallChange(() => setState(installState())), [])
  return state
}

/** "Instalar FINO": en Android abre el diálogo del navegador; en iPhone explica cómo agregarla a inicio. */
export function InstallApp({ compact = false }) {
  const state = useInstallState()
  const [howto, setHowto] = useState(false)
  if (state === 'nada' || state === 'instalada') return null

  const iosText = <p className="hint install-ios" role="note">En Safari tocá <b>Compartir</b> (el cuadrado con la flecha) y después <b>Agregar a inicio</b>. FINO queda como una app más.</p>

  if (compact) {
    return (
      <>
        <button type="button" className="install-link" onClick={() => (state === 'ofrecer' ? promptInstall() : setHowto((v) => !v))} aria-expanded={state === 'ios' ? howto : undefined}>Instalar FINO en el celular</button>
        {howto && iosText}
      </>
    )
  }
  return (
    <section className="acc-block" aria-labelledby="acc-app">
      <h2 id="acc-app">FINO en tu celular</h2>
      <p className="hint">Agregala a la pantalla de inicio y pedí con un toque, sin buscar el link.</p>
      {state === 'ofrecer'
        ? <button className="btn ghost block" type="button" onClick={promptInstall}>Instalar FINO</button>
        : iosText}
    </section>
  )
}
