import { Braces, ChevronLeft, ImagePlus, Lock, Plus, RefreshCw, Save, SquareDashed, Trash2, Unlock } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { Link, useLocation, useNavigate, useParams, useSearchParams } from 'react-router';
import { api } from '../api/endpoints';
import { useModelCatalog, useSaveTemplate, useTemplate, useTemplateCategories } from '../api/hooks';
import { ApiError, describeError } from '../api/http';
import type { Asset, GenerationMode, TemplateVariable } from '../api/types';
import { AssetPickerModal } from '../components/AssetPickerModal';
import { ModeToggle } from '../components/ModeToggle';
import { ModelPicker } from '../components/ModelPicker';
import { ParamsForm } from '../components/ParamsForm';
import { PromptPreview } from '../components/PromptPreview';
import { ErrorState, Spinner } from '../components/ui/Feedback';
import { useToast } from '../components/ui/Toast';
import { mergeParamValues, toParamPayload, type ParamFormValues } from '../lib/params';
import { syncVariables } from '../lib/prompt';
import type { TemplateDraft } from './StudioPage';

interface EditorImage {
  key: string;
  id?: string;
  label: string;
  asset: Asset | null;
  replaceable: boolean;
  required: boolean;
}

let localKey = 0;
const newKey = () => `img-${++localKey}`;

const referenceImages = (assets: Asset[]): EditorImage[] =>
  assets.map((asset, index) => ({
    key: newKey(),
    label: assets.length === 1 ? 'Imagen principal' : `Referencia ${index + 1}`,
    asset,
    replaceable: true,
    required: false,
  }));

export function TemplateEditorPage() {
  const { id } = useParams<{ id: string }>();
  const isEdit = Boolean(id);
  const [searchParams] = useSearchParams();
  const location = useLocation();
  const navigate = useNavigate();
  const toast = useToast();
  const { catalog, isLoading: modelsLoading } = useModelCatalog();
  const existing = useTemplate(id);
  const categories = useTemplateCategories();
  const save = useSaveTemplate();
  const promptRef = useRef<HTMLTextAreaElement>(null);

  const [loaded, setLoaded] = useState(!isEdit && !searchParams.get('fromGeneration'));
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [category, setCategory] = useState('');
  const [modelId, setModelId] = useState('nano-banana-2.1');
  const [mode, setMode] = useState<GenerationMode>('image-to-image');
  const [promptTemplate, setPromptTemplate] = useState('');
  const [variables, setVariables] = useState<TemplateVariable[]>([]);
  const [params, setParams] = useState<ParamFormValues>({});
  const [images, setImages] = useState<EditorImage[]>([]);
  const [coverAssetId, setCoverAssetId] = useState<string | null>(null);
  const [pickerTarget, setPickerTarget] = useState<string | 'new' | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});

  const modeDef = catalog.getMode(modelId, mode);
  const imageSpec = modeDef?.imageInput;
  const synced = syncVariables(promptTemplate, variables);

  // Carga inicial: plantilla existente, generación del historial o borrador del estudio
  useEffect(() => {
    if (isEdit) {
      const template = existing.data;
      if (!template || loaded) return;
      setName(template.name);
      setDescription(template.description ?? '');
      setCategory(template.category ?? '');
      setModelId(template.modelId);
      setMode(template.mode);
      setPromptTemplate(template.promptTemplate);
      setVariables(template.variables);
      setParams(template.params);
      setCoverAssetId(template.coverAssetId);
      setImages(
        template.images.map((image) => ({
          key: newKey(),
          id: image.id,
          label: image.label,
          asset: image.asset,
          replaceable: image.replaceable,
          required: image.required,
        })),
      );
      setLoaded(true);
      return;
    }

    const draft = (location.state as { draft?: TemplateDraft } | null)?.draft;
    if (draft) {
      setModelId(draft.modelId);
      setMode(draft.mode);
      setPromptTemplate(draft.prompt);
      setParams(draft.params);
      setImages(referenceImages(draft.inputs));
      navigate(location.pathname, { replace: true, state: null });
      return;
    }

    const fromGeneration = searchParams.get('fromGeneration');
    if (fromGeneration) {
      api.generations
        .get(fromGeneration)
        .then((generation) => {
          setName(`Plantilla · ${generation.modelName}`);
          setModelId(generation.modelId);
          setMode(generation.mode);
          setPromptTemplate(generation.prompt);
          setParams(generation.params);
          setImages(referenceImages(generation.inputs));
          setCoverAssetId(generation.outputs[0]?.id ?? null);
        })
        .catch((error) => toast.error(describeError(error)))
        .finally(() => setLoaded(true));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isEdit, existing.data]);

  // Mantiene los parámetros coherentes con el modelo/modo elegidos
  useEffect(() => {
    if (modeDef) setParams((previous) => mergeParamValues(modeDef.params, previous));
  }, [modeDef]);

  const updateVariable = (key: string, changes: Partial<TemplateVariable>) => {
    setVariables(() => synced.map((variable) => (variable.key === key ? { ...variable, ...changes } : variable)));
  };

  const updateImage = (key: string, changes: Partial<EditorImage>) => {
    setImages((list) => list.map((image) => (image.key === key ? { ...image, ...changes } : image)));
  };

  const insertVariable = () => {
    const base = 'variable';
    let index = synced.length + 1;
    while (promptTemplate.includes(`{{${base}_${index}}}`)) index++;
    const token = `{{${base}_${index}}}`;
    const textarea = promptRef.current;
    const start = textarea?.selectionStart ?? promptTemplate.length;
    const end = textarea?.selectionEnd ?? promptTemplate.length;
    setPromptTemplate(promptTemplate.slice(0, start) + token + promptTemplate.slice(end));
    requestAnimationFrame(() => {
      textarea?.focus();
      textarea?.setSelectionRange(start + 2, start + token.length - 2);
    });
  };

  const onPicked = (assets: Asset[]) => {
    if (pickerTarget === 'new') {
      setImages((list) => [
        ...list,
        ...assets.map((asset) => ({
          key: newKey(),
          label: list.length === 0 ? 'Imagen principal' : `Referencia ${list.length + 1}`,
          asset,
          replaceable: false,
          required: false,
        })),
      ]);
    } else if (pickerTarget && assets[0]) {
      updateImage(pickerTarget, { asset: assets[0] });
    }
  };

  const submit = async () => {
    if (!modeDef) return;
    setFieldErrors({});
    try {
      const template = await save.mutateAsync({
        id,
        input: {
          name,
          description: description || null,
          category: category || null,
          modelId,
          mode,
          promptTemplate,
          variables: synced,
          params: toParamPayload(modeDef.params, params),
          images:
            mode === 'image-to-image'
              ? images.map((image) => ({
                  id: image.id,
                  label: image.label,
                  assetId: image.asset?.id ?? null,
                  replaceable: image.asset ? image.replaceable : true,
                  required: image.required,
                }))
              : [],
          coverAssetId,
        },
      });
      toast.success(isEdit ? 'Plantilla guardada' : 'Plantilla creada');
      navigate(`/templates/${template.id}`);
    } catch (error) {
      if (error instanceof ApiError) {
        setFieldErrors(Object.fromEntries(error.issues.map((issue) => [issue.field, issue.message])));
      }
      toast.error(describeError(error));
    }
  };

  if (modelsLoading || (isEdit && existing.isLoading) || !loaded) {
    return (
      <div className="page" style={{ alignItems: 'center', paddingTop: 80 }}>
        <Spinner large />
      </div>
    );
  }
  if (isEdit && existing.error) {
    return (
      <div className="page">
        <ErrorState message={describeError(existing.error)} />
      </div>
    );
  }

  const maxImages = imageSpec?.max ?? 0;
  const defaultValues = Object.fromEntries(synced.map((variable) => [variable.key, variable.defaultValue]));

  return (
    <div className="page">
      <div className="page-header">
        <div>
          <Link to={isEdit ? `/templates/${id}` : '/templates'} className="breadcrumb">
            <ChevronLeft size={14} /> {isEdit ? 'Volver a la plantilla' : 'Plantillas'}
          </Link>
          <h1 className="page-title">{isEdit ? 'Editar plantilla' : 'Nueva plantilla'}</h1>
          <p className="page-subtitle">Define el prompt base, sus variables y las imágenes que se reutilizarán.</p>
        </div>
        <button className="btn btn-primary" onClick={submit} disabled={save.isPending || !name.trim() || !promptTemplate.trim()}>
          {save.isPending ? <Spinner /> : <Save size={16} />} Guardar plantilla
        </button>
      </div>

      <div className="editor">
        <div className="stack">
          <div className="card">
            <div className="card-header">
              <span className="card-title">Información</span>
            </div>
            <div className="card-body stack">
              <div className="field">
                <label className="label" htmlFor="tpl-name">
                  Nombre <span className="req">*</span>
                </label>
                <input
                  id="tpl-name"
                  className="input"
                  value={name}
                  maxLength={150}
                  placeholder="p. ej. Producto e-commerce con reseñas"
                  onChange={(event) => setName(event.target.value)}
                />
                {fieldErrors.name && <span className="error-text">{fieldErrors.name}</span>}
              </div>
              <div className="params-grid">
                <div className="field">
                  <label className="label" htmlFor="tpl-category">
                    Categoría
                  </label>
                  <input
                    id="tpl-category"
                    className="input"
                    list="tpl-categories"
                    value={category}
                    maxLength={100}
                    placeholder="E-commerce, Redes sociales…"
                    onChange={(event) => setCategory(event.target.value)}
                  />
                  <datalist id="tpl-categories">
                    {(categories.data ?? []).map((item) => (
                      <option key={item} value={item} />
                    ))}
                  </datalist>
                </div>
                <div className="field span-full">
                  <label className="label" htmlFor="tpl-description">
                    Descripción
                  </label>
                  <textarea
                    id="tpl-description"
                    className="textarea"
                    rows={2}
                    value={description}
                    maxLength={2000}
                    placeholder="Para qué sirve y qué hay que cambiar al usarla"
                    onChange={(event) => setDescription(event.target.value)}
                  />
                </div>
              </div>
            </div>
          </div>

          <div className="card">
            <div className="card-header">
              <span className="card-title">Modelo</span>
            </div>
            <div className="card-body stack">
              <ModelPicker families={catalog.families} modelId={modelId} onChange={setModelId} />
              <ModeToggle mode={mode} model={catalog.byId.get(modelId)} onChange={setMode} />
            </div>
          </div>

          <div className="card">
            <div className="card-header">
              <span className="card-title">Prompt base</span>
              <button type="button" className="btn btn-sm" onClick={insertVariable}>
                <Braces size={14} /> Insertar variable
              </button>
            </div>
            <div className="card-body stack">
              <div className="field">
                <textarea
                  ref={promptRef}
                  className="textarea prompt-input"
                  rows={8}
                  value={promptTemplate}
                  placeholder="Fotografía de {{producto}} sobre fondo {{fondo}}, con tres tarjetas de reseñas: «{{resena_1}}»…"
                  onChange={(event) => setPromptTemplate(event.target.value)}
                />
                <span className="hint">
                  Escribe <span className="var-chip">{'{{nombre}}'}</span> donde quieras un hueco que se rellene al usar la plantilla. Las
                  variables se detectan solas.
                </span>
                {fieldErrors.promptTemplate && <span className="error-text">{fieldErrors.promptTemplate}</span>}
              </div>

              {synced.length > 0 && (
                <div className="stack-sm">
                  <span className="section-title">Variables ({synced.length})</span>
                  {synced.map((variable) => (
                    <div key={variable.key} className="variable-row">
                      <div className="variable-key">
                        <span className="var-chip">{`{{${variable.key}}}`}</span>
                        <label className="checkbox">
                          <input
                            type="checkbox"
                            checked={variable.required}
                            onChange={(event) => updateVariable(variable.key, { required: event.target.checked })}
                          />
                          Obligatoria
                        </label>
                      </div>
                      <div className="field">
                        <label className="label">Etiqueta</label>
                        <input
                          className="input"
                          value={variable.label}
                          maxLength={100}
                          onChange={(event) => updateVariable(variable.key, { label: event.target.value })}
                        />
                      </div>
                      <div className="field">
                        <label className="label">Tipo de campo</label>
                        <select
                          className="select"
                          value={variable.type}
                          onChange={(event) => updateVariable(variable.key, { type: event.target.value as TemplateVariable['type'] })}
                        >
                          <option value="text">Una línea</option>
                          <option value="textarea">Párrafo</option>
                        </select>
                      </div>
                      <div className="field">
                        <label className="label">Valor por defecto</label>
                        <input
                          className="input"
                          value={variable.defaultValue}
                          onChange={(event) => updateVariable(variable.key, { defaultValue: event.target.value })}
                        />
                      </div>
                      <div className="field">
                        <label className="label">Ejemplo (placeholder)</label>
                        <input
                          className="input"
                          value={variable.placeholder}
                          maxLength={300}
                          onChange={(event) => updateVariable(variable.key, { placeholder: event.target.value })}
                        />
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>

          {mode === 'image-to-image' && (
            <div className="card">
              <div className="card-header">
                <div>
                  <span className="card-title">Imágenes de referencia</span>
                  <p className="hint">
                    Fija las que siempre se usan (un fondo, un logo, un estilo) y deja reemplazables las que cambian (el producto).
                  </p>
                </div>
                <span className="badge">
                  {images.length}/{maxImages}
                </span>
              </div>
              <div className="card-body stack-sm">
                {images.map((image) => (
                  <div key={image.key} className="image-slot">
                    {image.asset ? (
                      <div className="thumb">
                        <img src={image.asset.thumbnailUrl} alt={image.label} />
                      </div>
                    ) : (
                      <button type="button" className="empty-slot" onClick={() => setPickerTarget(image.key)} title="Elegir imagen por defecto">
                        <SquareDashed size={22} />
                      </button>
                    )}
                    <div className="stack-sm">
                      <div className="row" style={{ flexWrap: 'nowrap' }}>
                        <input
                          className="input"
                          value={image.label}
                          maxLength={150}
                          placeholder="Nombre de la imagen (p. ej. Foto del producto)"
                          onChange={(event) => updateImage(image.key, { label: event.target.value })}
                        />
                        <button
                          type="button"
                          className="btn btn-icon btn-danger"
                          onClick={() => setImages((list) => list.filter((item) => item.key !== image.key))}
                          aria-label="Eliminar imagen"
                          title="Eliminar"
                        >
                          <Trash2 size={15} />
                        </button>
                      </div>
                      <div className="row">
                        {image.asset ? (
                          <label className="checkbox" title="Si está activado, al usar la plantilla se puede cambiar esta imagen">
                            <input
                              type="checkbox"
                              checked={image.replaceable}
                              onChange={(event) => updateImage(image.key, { replaceable: event.target.checked })}
                            />
                            {image.replaceable ? <Unlock size={13} /> : <Lock size={13} />} Reemplazable al usarla
                          </label>
                        ) : (
                          <span className="badge info">Hueco: se sube al usar la plantilla</span>
                        )}
                        <label className="checkbox">
                          <input
                            type="checkbox"
                            checked={image.required}
                            onChange={(event) => updateImage(image.key, { required: event.target.checked })}
                          />
                          Obligatoria
                        </label>
                        <button type="button" className="btn btn-sm btn-ghost" onClick={() => setPickerTarget(image.key)}>
                          <RefreshCw size={13} /> {image.asset ? 'Cambiar' : 'Poner imagen por defecto'}
                        </button>
                        {image.asset && (
                          <button type="button" className="btn btn-sm btn-ghost" onClick={() => updateImage(image.key, { asset: null, replaceable: true })}>
                            Convertir en hueco
                          </button>
                        )}
                      </div>
                    </div>
                  </div>
                ))}
                {fieldErrors.images && <span className="error-text">{fieldErrors.images}</span>}
                <div className="row">
                  <button type="button" className="btn" disabled={images.length >= maxImages} onClick={() => setPickerTarget('new')}>
                    <ImagePlus size={15} /> Añadir imagen fija
                  </button>
                  <button
                    type="button"
                    className="btn"
                    disabled={images.length >= maxImages}
                    onClick={() =>
                      setImages((list) => [
                        ...list,
                        { key: newKey(), label: list.length === 0 ? 'Foto del producto' : `Imagen ${list.length + 1}`, asset: null, replaceable: true, required: true },
                      ])
                    }
                  >
                    <Plus size={15} /> Añadir hueco para rellenar
                  </button>
                </div>
                {images.length > maxImages && (
                  <span className="error-text">Este modelo admite como máximo {maxImages} imágenes de referencia.</span>
                )}
              </div>
            </div>
          )}

          {modeDef && (
            <div className="card">
              <div className="card-header">
                <span className="card-title">Parámetros por defecto</span>
              </div>
              <div className="card-body">
                <ParamsForm definitions={modeDef.params} values={params} onChange={setParams} />
              </div>
            </div>
          )}
        </div>

        <div className="stack sticky-side">
          <div className="card">
            <div className="card-header">
              <span className="card-title">Vista previa del prompt</span>
            </div>
            <div className="card-body stack-sm">
              <PromptPreview template={promptTemplate} variables={synced} values={defaultValues} />
              <span className="hint">Resaltadas las variables; en rojo las obligatorias sin valor por defecto.</span>
            </div>
          </div>
          <div className="card card-pad stack-sm small muted">
            <strong style={{ color: 'var(--text)' }}>Cómo se usa</strong>
            <span>1. Al abrir la plantilla, se rellenan las variables y se suben las imágenes de los huecos.</span>
            <span>2. Las imágenes fijas se envían siempre; las reemplazables se pueden cambiar en cada uso.</span>
            <span>3. Cada uso queda en el historial enlazado a la plantilla.</span>
          </div>
        </div>
      </div>

      <AssetPickerModal
        open={pickerTarget !== null}
        onClose={() => setPickerTarget(null)}
        onPick={onPicked}
        max={pickerTarget === 'new' ? Math.max(1, maxImages - images.length) : 1}
        title={pickerTarget === 'new' ? 'Añadir imágenes fijas' : 'Elegir imagen'}
      />
    </div>
  );
}
