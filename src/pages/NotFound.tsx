import { ButtonLink } from '../components/Button'
import { Mark } from '../components/Logo'
import { useDocumentTitle } from '../lib/useDocumentTitle'

export function NotFound() {
  useDocumentTitle('Page not found')
  return (
    <div className="frame flex flex-col items-start gap-6 px-4 py-20 sm:px-6 sm:py-28">
      <p className="flex items-center gap-2 text-base text-ink">
        <Mark className="size-[18px] text-pine" />
        404
      </p>
      <h1 className="display max-w-[20ch] text-3xl sm:text-5xl">
        This route leads nowhere. <span className="text-mist">Let’s plan a new one.</span>
      </h1>
      <div className="flex flex-wrap gap-2">
        <ButtonLink to="/" mark className="min-w-[180px]">
          Plan a journey
        </ButtonLink>
        <ButtonLink to="/data" variant="outline" mark className="min-w-[180px]">
          Data & method
        </ButtonLink>
      </div>
    </div>
  )
}
