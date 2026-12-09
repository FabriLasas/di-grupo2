import { test, expect, afterEach, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'

afterEach(() => { vi.unstubAllGlobals(); vi.resetModules() })

const load = async () => {
  const lib = await import('../src/lib/install.js')
  const { InstallApp } = await import('../src/ui/InstallApp.jsx')
  lib.listenForInstall()
  return { lib, InstallApp }
}

test('sin aviso del navegador ni iPhone no muestra nada', async () => {
  const { InstallApp } = await load()
  const { container } = render(<InstallApp compact />)
  expect(container).toBeEmptyDOMElement()
})

test('Android: aparece cuando el navegador ofrece instalar y abre su diálogo', async () => {
  const { InstallApp } = await load()
  render(<InstallApp compact />)
  const e = new Event('beforeinstallprompt')
  e.prompt = vi.fn(async () => {})
  e.userChoice = Promise.resolve({ outcome: 'accepted' })
  window.dispatchEvent(e)
  await userEvent.click(await screen.findByRole('button', { name: 'Instalar FINO en el celular' }))
  expect(e.prompt).toHaveBeenCalledOnce()
  window.dispatchEvent(new Event('appinstalled'))
  await vi.waitFor(() => expect(screen.queryByRole('button', { name: 'Instalar FINO en el celular' })).toBeNull())
})

test('iPhone: explica cómo agregarla a inicio', async () => {
  vi.stubGlobal('navigator', { ...navigator, userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X)' })
  const { InstallApp } = await load()
  render(<InstallApp />)
  expect(screen.getByRole('heading', { name: 'FINO en tu celular' })).toBeInTheDocument()
  expect(screen.getByRole('note')).toHaveTextContent('Agregar a inicio')
})
