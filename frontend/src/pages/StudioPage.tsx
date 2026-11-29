import { LayoutTemplate, Sparkles, Wand2 } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router';
import { api } from '../api/endpoints';
import { useCostEstimate, useCreateGeneration, useGeneration, useGenerations, useModelCatalog } from '../api/hooks';
import { describeError } from '../api/http';
import type { Asset, GenerationMode } from '../api/types';
import { CostEstimateBar } from '../components/CostInfo';
import { GenerationCard } from '../components/GenerationCard';
import { GenerationResult } from '../components/GenerationResult';
import { ImageInputs } from '../components/ImageInputs';
import { ModeToggle } from '../components/ModeToggle';
import { ModelPicker } from '../components/ModelPicker';
import { ParamsForm } from '../components/ParamsForm';
import { ErrorState, Spinner } from '../components/ui/Feedback';
import { useToast } from '../components/ui/Toast';
import { mergeParamValues, toParamPayload, type ParamFormValues } from '../lib/params';

const DRAFT_KEY = 'fal-studio:draft';
const DEFAULT_MODEL = 'nano-banana-2.1';

interface StudioDraft {
  modelId: string;
  mode: GenerationMode;
  prompt: string;
  params: ParamFormValues;
  inputs: Asset[];
}

function loadDraft(): Partial<StudioDraft> {
  try {
    return JSON.parse(localStorage.getItem(DRAFT_KEY) ?? '{}') as Partial<StudioDraft>;
  } catch {
    return {};
  }
}

/** Datos con los que el editor de plantillas puede precargarse (vía estado de navegación). */
export type TemplateDraft = Omit<StudioDraft, 'params'> & { params: ParamFormValues };

export function StudioPage() {
  const { catalog, isLoading, error, refetch } = useModelCatalog();
  const [searchParams, setSearchParams] = useSearchParams();
  const navigate = useNavigate();
  const toast = useToast();

  const [draft] = useState(loadDraft);
  const [modelId, setModelId] = useState(draft.modelId ?? DEFAULT_MODEL);
  const [mode, setMode] = useState<GenerationMode>(draft.mode ?? 'text-to-image');
  const [prompt, setPrompt] = useState(draft.prompt ?? '');
  const [params, setParams] = useState<ParamFormValues>(draft.params ?? {});
  const [inputs, setInputs] = useState<Asset[]>(draft.inputs ?? []);
  const [currentId, setCurrentId] = useState<string | null>(null);

  const current = useGeneration(currentId);
  const recent = useGenerations({ page: 1, pageSize: 8 });
  const create = useCreateGeneration();

  const model = catalog.byId.get(modelId);
  const modeDef = model?.modes[mode];
  const imageSpec = modeDef?.imageInput;

  // Si el modelo guardado ya no existe, usa el primero del catálogo
  useEffect(() => {
    const first = catalog.families[0]?.models[0];
    if (first && !catalog.byId.has(modelId)) setModelId(catalog.byId.has(DEFAULT_MODEL) ? DEFAULT_MODEL : first.id);
  }, [catalog, modelId]);

  // Al cambiar de modelo o modo, conserva los parámetros que sigan siendo válidos
  useEffect(() => {
    if (model && !model.modes[mode]) setMode(mode === 'text-to-image' ? 'image-to-image' : 'text-to-image');
    if (modeDef) setParams((previous) => mergeParamValues(modeDef.params, previous));
  }, [model, mode, modeDef]);

  // Las referencias del borrador pueden haberse borrado desde otra pantalla: descarta las que ya no existan
  useEffect(() => {
    if (!draft.inputs?.length) return;
    Promise.allSettled(draft.inputs.map((asset) => api.assets.get(asset.id))).then((results) => {
      const alive = new Set(results.flatMap((result) => (result.status === 'fulfilled' ? [result.value.id] : [])));
      setInputs((list) => list.filter((asset) => alive.has(asset.id)));
    });
  }, [draft]);

  // Guarda el borrador para no perderlo al navegar
  useEffect(() => {
    localStorage.setItem(DRAFT_KEY, JSON.stringify({ modelId, mode, prompt, params, inputs } satisfies StudioDraft));
  }, [modelId, mode, prompt, params, inputs]);

  // ?from=<generación> reutiliza una ejecución · ?ref=<imagen> la usa como referencia
  useEffect(() => {
    const from = searchParams.get('from');
    const ref = searchParams.get('ref');
    if ((!from && !ref) || catalog.families.length === 0) return;
    let cancelled = false;
    (async () => {
      try {
        if (from) {
          const generation = await api.generations.get(from);
          if (cancelled) return;
          setModelId(generation.modelId);
          setMode(generation.mode);
          setPrompt(generation.prompt);
          const definitions = catalog.getMode(generation.modelId, generation.mode)?.params;
          setParams(definitions ? mergeParamValues(definitions, generation.params) : generation.params);
          setInputs(generation.inputs);
          toast.info('Configuración cargada desde el historial');
        }
        if (ref) {
          const asset = await api.assets.get(ref);
          if (cancelled) return;
          setMode('image-to-image');
          setInputs((list) => (list.some((item) => item.id === asset.id) ? list : [...list, asset]));
        }
      } catch (err) {
        if (!cancelled) toast.error(describeError(err));
      } finally {
        if (!cancelled) setSearchParams({}, { replace: true });
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [searchParams, setSearchParams, toast, catalog]);

  const tooManyImages = mode === 'image-to-image' && imageSpec ? inputs.length > imageSpec.max : false;
  const missingImages = mode === 'image-to-image' && imageSpec ? inputs.length < imageSpec.min : false;
  const numImages = typeof params.num_images === 'number' ? params.num_images : 1;
  const canSubmit = Boolean(modeDef) && prompt.trim().length > 0 && !tooManyImages && !missingImages && !create.isPending;

  // Coste estimado de lo que se lanzaría ahora mismo (se recalcula al cambiar cualquier ajuste)
  const estimate = useCostEstimate(
    modeDef
      ? {
          modelId,
          mode,
          prompt,
          params: toParamPayload(modeDef.params, params),
          inputAssetIds: mode === 'image-to-image' ? inputs.map((asset) => asset.id) : [],
        }
      : null,
  );

  const submit = async () => {
    if (!modeDef || !canSubmit) return;
    try {
      const generation = await create.mutateAsync({
        modelId,
        mode,
        prompt,
        params: toParamPayload(modeDef.params, params),
        inputAssetIds: mode === 'image-to-image' ? inputs.map((asset) => asset.id) : [],
      });
      setCurrentId(generation.id);
    } catch (err) {
      toast.error(describeError(err));
    }
  };

  const saveAsTemplate = () => {
    const state: TemplateDraft = { modelId, mode, prompt, params, inputs: mode === 'image-to-image' ? inputs : [] };
    navigate('/templates/new', { state: { draft: state } });
  };

  if (isLoading) {
    return (
      <div className="page" style={{ alignItems: 'center', paddingTop: 80 }}>
        <Spinner large />
      </div>
    );
  }
  if (error) {
    return (
      <div className="page">
        <ErrorState message={describeError(error)} onRetry={() => refetch()} />
      </div>
    );
  }

  return (
    <div className="page">
      <div className="page-header">
        <div>
          <h1 className="page-title">Estudio</h1>
          <p className="page-subtitle">Genera imágenes desde texto o transforma imágenes de referencia.</p>
        </div>
        <div className="row">
          <button className="btn" onClick={saveAsTemplate} disabled={!prompt.trim()}>
            <LayoutTemplate size={16} /> Guardar como plantilla
          </button>
        </div>
      </div>

      <div className="studio">
        <form
          className="card studio-panel"
          onSubmit={(event) => {
            event.preventDefault();
            void submit();
          }}
        >
          <div className="card-body">
            <section className="stack-sm">
              <span className="section-title">Modelo</span>
              <ModelPicker families={catalog.families} modelId={modelId} onChange={setModelId} />
            </section>

            <section className="stack-sm">
              <span className="section-title">Modo</span>
              <ModeToggle mode={mode} model={model} onChange={setMode} />
            </section>

            {mode === 'image-to-image' && imageSpec && (
              <section className="stack-sm">
                <span className="section-title">Imágenes de referencia</span>
                <ImageInputs assets={inputs} onChange={setInputs} max={imageSpec.max} acceptPaste />
                {tooManyImages && (
                  <span className="error-text">
                    {model?.name} admite como máximo {imageSpec.max} imagen{imageSpec.max === 1 ? '' : 'es'}: quita{' '}
                    {inputs.length - imageSpec.max}.
                  </span>
                )}
              </section>
            )}

            <section className="field">
              <label className="section-title" htmlFor="prompt">
                Prompt
              </label>
              <textarea
                id="prompt"
                className="textarea prompt-input"
                placeholder={
                  mode === 'image-to-image'
                    ? 'Describe el cambio: «convierte la foto en una ilustración acuarela», «pon el producto sobre una mesa de mármol»…'
                    : 'Describe la imagen: sujeto, estilo, luz, composición, texto que debe aparecer…'
                }
                value={prompt}
                onChange={(event) => setPrompt(event.target.value)}
                onKeyDown={(event) => {
                  if (event.key === 'Enter' && (event.ctrlKey || event.metaKey)) {
                    event.preventDefault();
                    void submit();
                  }
                }}
              />
              <span className="hint">{prompt.length.toLocaleString('es-ES')} caracteres</span>
            </section>

            {modeDef && (
              <section className="stack-sm">
                <span className="section-title">Parámetros</span>
                <ParamsForm definitions={modeDef.params} values={params} onChange={setParams} />
              </section>
            )}
          </div>

          <div className="studio-submit">
            <CostEstimateBar data={estimate.data} isUpdating={estimate.isUpdating} error={estimate.error} />
            <button type="submit" className="btn btn-gradient btn-lg btn-block" disabled={!canSubmit}>
              {create.isPending ? <Spinner /> : <Wand2 size={18} />}
              Generar{numImages > 1 ? ` ${numImages} imágenes` : ''}
              <span className="kbd">Ctrl ↵</span>
            </button>
            {missingImages && <p className="hint" style={{ marginTop: 8, textAlign: 'center' }}>Añade al menos una imagen de referencia.</p>}
          </div>
        </form>

        <div className="stack sticky-side">
          <GenerationResult generation={current.data} onRerun={(generation) => setCurrentId(generation.id)} />

          <div className="stack-sm">
            <div className="row-between">
              <span className="section-title">Recientes</span>
              <Link to="/history" className="btn btn-sm btn-ghost">
                Ver historial
              </Link>
            </div>
            {recent.data && recent.data.items.length > 0 ? (
              <div className="gallery compact">
                {recent.data.items.map((generation) => (
                  <GenerationCard key={generation.id} generation={generation} />
                ))}
              </div>
            ) : (
              <div className="card card-pad row muted">
                <Sparkles size={16} /> Tus generaciones aparecerán aquí y se guardan en la base de datos.
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
