import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { FullPageLoader } from './FullPageLoader'

describe('FullPageLoader', () => {
  it('announces the loading label and hides the brand animation from assistive tech', () => {
    const { container } = render(<FullPageLoader label="Checking your session…" />)

    const status = screen.getByRole('status')
    expect(status).toHaveTextContent('Checking your session…')
    expect(status).toHaveAttribute('aria-live', 'polite')

    const svg = container.querySelector('svg')
    expect(svg).not.toBeNull()
    expect(svg).toHaveAttribute('aria-hidden', 'true')
    expect(svg?.querySelectorAll('path')).toHaveLength(4)
  })

  it('uses a default loading label', () => {
    render(<FullPageLoader />)
    expect(screen.getByRole('status')).toHaveTextContent('Loading…')
  })
})
