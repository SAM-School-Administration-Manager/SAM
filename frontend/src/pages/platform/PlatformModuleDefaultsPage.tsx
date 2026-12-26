import { useEffect, useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Alert } from '../../components/ui/Alert'
import { useToast } from '../../components/ui/Toast'
import { ApiError, apiFetch } from '../../lib/api'
import type { PlatformModuleDefaultsResponse, SchoolModules } from '../../lib/types'
import {
  DEFAULT_MODULES,
  ModuleCheckboxes,
  platformButtonClass,
  platformCardClass,
} from './shared'

export function PlatformModuleDefaultsPage() {
  const queryClient = useQueryClient()
  const toast = useToast()
  const [modules, setModules] = useState<SchoolModules>(DEFAULT_MODULES)

  const defaultsQuery = useQuery({
    queryKey: ['platform-module-defaults'],
    queryFn: () => apiFetch<PlatformModuleDefaultsResponse>('/platform/module-defaults'),
  })

  useEffect(() => {
    if (defaultsQuery.data) setModules(defaultsQuery.data.defaults)
  }, [defaultsQuery.data])

  const saveMutation = useMutation({
    mutationFn: (next: SchoolModules) =>
      apiFetch<PlatformModuleDefaultsResponse>('/platform/module-defaults', {
        method: 'PUT',
        body: { defaults: next },
      }),
    onSuccess: (response) => {
      setModules(response.defaults)
      queryClient.setQueryData(['platform-module-defaults'], response)
      toast.success('Module defaults saved.')
    },
    onError: (error) => {
      toast.error(error instanceof ApiError ? error.message : 'Could not save module defaults.')
    },
  })

  return (
    <div className="flex flex-col gap-lg">
      <div>
        <p className="font-label text-label-sm uppercase text-accent">Platform console</p>
        <h1 className="mt-xs font-headline text-headline-lg-mobile text-on-surface md:text-headline-md">
          Module defaults
        </h1>
        <p className="mt-xs max-w-2xl text-pretty font-body text-body-md text-on-surface-variant">
          Applied to newly created schools; existing schools can be changed per-school from school
          detail.
        </p>
      </div>

      <section className={platformCardClass}>
        {defaultsQuery.isPending && (
          <p className="font-body text-body-md text-on-surface-variant">
            Loading module defaults…
          </p>
        )}
        {defaultsQuery.isError && (
          <Alert>
            <div className="flex flex-wrap items-center justify-between gap-sm">
              <span>
                {defaultsQuery.error instanceof ApiError
                  ? defaultsQuery.error.message
                  : 'We could not load module defaults.'}
              </span>
              <button
                type="button"
                onClick={() => void defaultsQuery.refetch()}
                className="font-label text-label-md underline underline-offset-2"
              >
                Try again
              </button>
            </div>
          </Alert>
        )}
        {defaultsQuery.data && (
          <form
            className="flex flex-col gap-md"
            onSubmit={(event) => {
              event.preventDefault()
              saveMutation.mutate(modules)
            }}
          >
            <div>
              <h2 className="font-title text-title-lg text-on-surface">Default modules</h2>
              <p className="mt-xs font-body text-body-sm text-on-surface-variant">
                Choose which modules start enabled when a new school is created.
              </p>
            </div>
            <ModuleCheckboxes modules={modules} onChange={setModules} />
            <div className="flex justify-end">
              <button
                type="submit"
                disabled={saveMutation.isPending}
                className={platformButtonClass}
              >
                {saveMutation.isPending ? 'Saving…' : 'Save defaults'}
              </button>
            </div>
          </form>
        )}
      </section>
    </div>
  )
}
