import { ChevronLeft, ChevronRight, History, Pencil, SlidersHorizontal, Undo2, Upload, Wand2 } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { Link, useParams } from 'react-router';
import { api } from '../api/endpoints';
import { useGeneration, useGenerations, useModelCatalog, useRunTemplate, useTemplate, useTemplateCostEstimate } from '../api/hooks';
import { describeError } from '../api/http';
import type { Asset, Template } from '../api/types';
import { AssetPickerModal } from '../components/AssetPickerModal';
import { CostEstimateBar } from '../components/CostInfo';
import { Dropzone } from '../components/Dropzone';
import { GenerationCard } from '../components/GenerationCard';
import { GenerationResult } from '../components/GenerationResult';
import { ImageInputs } from '../components/ImageInputs';
import { ModelPicker } from '../components/ModelPicker';
import { ParamsForm } from '../components/ParamsForm';
import { PromptPreview } from '../components/PromptPreview';
import { ErrorState, Spinner } from '../components/ui/Feedback';
import { useToast } from '../components/ui/Toast';
import { useImageUpload } from '../components/useImageUpload';
import { MODE_LABELS } from '../lib/format';
import { mergeParamValues, toParamPayload, type ParamFormValues } from '../lib/params';
import { renderSegments } from '../lib/prompt';

export function TemplateRunPage() {
  const { id } = useParams<{ id: string }>();
  const query = useTemplate(id);

  if (query.isLoading) {
    return (
      <div className="page" style={{ alignItems: 'center', paddingTop: 80 }}>
        <Spinner large />
      </div>
    );
  }
  if (query.error || !query.data) {
    return (
      <div className="page">
        <ErrorState message={query.error ? describeError(query.error) : 'Plantilla no encontrada'} />
      </div>
    );
  }
  return <TemplateRunner key={query.data.id} template={query.data} />;
}

function TemplateRunner({ template }: { template: Template }) {
  const toast = useToast();
  const { catalog } = useModelCatalog();
  const run = useRunTemplate();
  const { upload, isUploading } = useImageUpload();

  const [values, setValues] = useState<Record<string, string>>(() =>
    Object.fromEntries(template.variables.map((variable) => [variable.key, variable.defaultValue])),
  );
  const [replacements, setReplacements] = useState<Record<string, Asset>>({});
  const [extraAssets, setExtraAssets] = useState<Asset[]>([]);
  const [overrideModel, setOverrideModel] = useState(false);
  const [modelId, setModelId] = useState(template.modelId);
  const [params, setParams] = useState<ParamFormValues>({});
  const [pickerFor, setPickerFor] = useState<string | null>(null);
  const [currentId, setCurrentId] = useState<string | null>(null);

  const current = useGeneration(currentId);
  const runs = useGenerations({ templateId: template.id, page: 1, pageSize: 8 });

  const effectiveModelId = overrideModel ? modelId : template.modelId;
  const modeDef = catalog.getMode(effectiveModelId, template.mode);
  const isImageMode = template.mode === 'image-to-image';

  useEffect(() => {
    if (modeDef) setParams((previous) => mergeParamValues(modeDef.params, { ...template.params, ...previous }));
  }, [modeDef, template.params]);

  const { missing } = useMemo(() => renderSegments(template.promptTemplate, template.variables, values), [template, values]);

  const imageFor = (imageId: string) => replacements[imageId] ?? template.images.find((image) => image.id === imageId)?.asset ?? null;
  const missingImages = isImageMode ? template.images.filter((image) => image.required && !imageFor(image.id)) : [];
  const totalImages = isImageMode
    ? template.images.filter((image) => imageFor(image.id)).length + extraAssets.length
    : 0;
  const maxImages = modeDef?.imageInput?.max ?? 0;
  const tooManyImages = isImageMode && totalImages > maxImages;
  const canRun = Boolean(modeDef) && missing.length === 0 && missingImages.length === 0 && !tooManyImages && !run.isPending;

  const runInput = modeDef
    ? {
        variables: values,
        images: Object.fromEntries(Object.entries(replacements).map(([imageId, asset]) => [imageId, asset.id])),
        extraAssetIds: extraAssets.map((asset) => asset.id),
        modelId: overrideModel ? modelId : undefined,
        params: toParamPayload(modeDef.params, params),
      }
    : null;
  const estimate = useTemplateCostEstimate(template.id, runInput);

  const loadLastValues = async () => {
    try {
      const last = await api.generations.list({ templateId: template.id, page: 1, pageSize: 1 });
      const generation = last.items[0];
      if (!generation?.templateValues) {
        toast.info('Esta plantilla aún no se ha usado');
        return;
      }
      setValues((previous) => ({ ...previous, ...generation.templateValues!.variables }));
      const byId = new Map(generation.inputs.map((asset) => [asset.id, asset]));
      const restored: Record<string, Asset> = {};
      for (const [imageId, assetId] of Object.entries(generation.templateValues.images)) {
        const image = template.images.find((item) => item.id === imageId);
        const asset = byId.get(assetId);
        if (image?.replaceable && asset && asset.id !== image.assetId) restored[imageId] = asset;
      }
      setReplacements(restored);
      toast.success('Valores de la última ejecución cargados');
    } catch (error) {
      toast.error(describeError(error));
    }
  };

  const submit = async () => {
    if (!runInput || !canRun) return;
    try {
      const generation = await run.mutateAsync({ id: template.id, input: runInput });
      setCurrentId(generation.id);
    } catch (error) {
      toast.error(describeError(error));
    }
  };

  return (
    <div className="page">
      <div className="page-header">
        <div>
          <Link to="/templates" className="breadcrumb">
            <ChevronLeft size={14} /> Plantillas
          </Link>
          <h1 className="page-title">{template.name}</h1>
          <p className="page-subtitle">
            {template.description ?? `${template.modelName ?? template.modelId} · ${MODE_LABELS[template.mode]}`}
          </p>
        </div>
        <div className="row">
          <button className="btn" onClick={loadLastValues} disabled={template.usageCount === 0}>
            <History size={16} /> Cargar última ejecución
          </button>
          <Link className="btn" to={`/templates/${template.id}/edit`}>
            <Pencil size={16} /> Editar plantilla
          </Link>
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
            <div className="row" style={{ gap: 6 }}>
              {template.category && <span className="badge accent">{template.category}</span>}
              <span className="badge">{(overrideModel ? catalog.byId.get(modelId)?.name : template.modelName) ?? template.modelId}</span>
              <span className="badge">{MODE_LABELS[template.mode]}</span>
            </div>

            {isImageMode && template.images.length > 0 && (
              <section className="stack-sm">
                <span className="section-title">Imágenes</span>
                {template.images.map((image) => {
                  const asset = imageFor(image.id);
                  const replaced = Boolean(replacements[image.id]);
                  return (
                    <div key={image.id} className="image-slot">
                      {asset ? (
                        <div className="thumb">
                          <img src={asset.thumbnailUrl} alt={image.label} />
                        </div>
                      ) : (
                        <Dropzone
                          compact
                          multiple={false}
                          busy={isUploading}
                          onFiles={async (files) => {
                            const [uploaded] = await upload(files);
                            if (uploaded) setReplacements((map) => ({ ...map, [image.id]: uploaded }));
                          }}
                        >
                          <span>Subir</span>
                        </Dropzone>
                      )}
                      <div className="stack-sm">
                        <div className="row">
                          <strong>{image.label}</strong>
                          {image.required && <span className="badge accent">Obligatoria</span>}
                          {!image.replaceable && <span className="badge">Fija</span>}
                          {replaced && <span className="badge good">Cambiada</span>}
                        </div>
                        {image.replaceable ? (
                          <div className="row">
                            <button type="button" className="btn btn-sm" onClick={() => setPickerFor(image.id)}>
                              <Upload size={13} /> {asset ? 'Cambiar' : 'Elegir'}
                            </button>
                            {replaced && (
                              <button
                                type="button"
                                className="btn btn-sm btn-ghost"
                                onClick={() =>
                                  setReplacements((map) => {
                                    const next = { ...map };
                                    delete next[image.id];
                                    return next;
                                  })
                                }
                              >
                                <Undo2 size={13} /> {image.asset ? 'Restablecer' : 'Quitar'}
                              </button>
                            )}
                          </div>
                        ) : (
                          <span className="hint">Se envía siempre con la plantilla.</span>
                        )}
                      </div>
                    </div>
                  );
                })}
                {missingImages.length > 0 && <span className="error-text">Falta: {missingImages.map((image) => image.label).join(', ')}</span>}
              </section>
            )}

            {template.variables.length > 0 && (
              <section className="stack">
                <span className="section-title">Contenido</span>
                {template.variables.map((variable) => {
                  const empty = !values[variable.key]?.trim() && !variable.defaultValue;
                  return (
                    <div key={variable.key} className="field">
                      <label className="label" htmlFor={`var-${variable.key}`}>
                        {variable.label} {variable.required && <span className="req">*</span>}
                      </label>
                      {variable.type === 'textarea' ? (
                        <textarea
                          id={`var-${variable.key}`}
                          className="textarea"
                          rows={2}
                          placeholder={variable.placeholder}
                          value={values[variable.key] ?? ''}
                          onChange={(event) => setValues((map) => ({ ...map, [variable.key]: event.target.value }))}
                        />
                      ) : (
                        <input
                          id={`var-${variable.key}`}
                          className="input"
                          placeholder={variable.placeholder}
                          value={values[variable.key] ?? ''}
                          onChange={(event) => setValues((map) => ({ ...map, [variable.key]: event.target.value }))}
                        />
                      )}
                      {variable.required && empty && missing.includes(variable.key) && <span className="hint">Obligatoria</span>}
                    </div>
                  );
                })}
              </section>
            )}

            <section className="stack-sm">
              <span className="section-title">Prompt final</span>
              <PromptPreview template={template.promptTemplate} variables={template.variables} values={values} />
            </section>

            <details className="advanced">
              <summary>
                <ChevronRight size={14} /> <SlidersHorizontal size={14} /> Ajustes de esta ejecución
              </summary>
              <div className="advanced-body stack">
                {isImageMode && (
                  <div className="stack-sm">
                    <span className="label">Referencias adicionales (solo esta vez)</span>
                    <ImageInputs assets={extraAssets} onChange={setExtraAssets} max={Math.max(0, maxImages - (totalImages - extraAssets.length))} />
                  </div>
                )}
                <label className="row-between" style={{ cursor: 'pointer' }}>
                  <span className="label">Usar otro modelo</span>
                  <span className="switch">
                    <input type="checkbox" checked={overrideModel} onChange={(event) => setOverrideModel(event.target.checked)} />
                    <span />
                  </span>
                </label>
                {overrideModel && <ModelPicker families={catalog.families} modelId={modelId} mode={template.mode} onChange={setModelId} />}
                {modeDef && <ParamsForm definitions={modeDef.params} values={params} onChange={setParams} />}
              </div>
            </details>
          </div>

          <div className="studio-submit">
            <CostEstimateBar data={estimate.data} isUpdating={estimate.isUpdating} error={estimate.error} />
            <button type="submit" className="btn btn-gradient btn-lg btn-block" disabled={!canRun}>
              {run.isPending ? <Spinner /> : <Wand2 size={18} />} Generar con la plantilla
            </button>
            {tooManyImages && (
              <p className="error-text" style={{ marginTop: 8, textAlign: 'center' }}>
                El modelo admite como máximo {maxImages} imágenes.
              </p>
            )}
          </div>
        </form>

        <div className="stack sticky-side">
          <GenerationResult
            generation={current.data}
            emptyText="Rellena el contenido, cambia las imágenes que quieras y pulsa Generar."
            onRerun={(generation) => setCurrentId(generation.id)}
          />
          <div className="stack-sm">
            <div className="row-between">
              <span className="section-title">Ejecuciones de esta plantilla</span>
              {runs.data && runs.data.total > 0 && (
                <Link to={`/history?templateId=${template.id}`} className="btn btn-sm btn-ghost">
                  <History size={13} /> Ver las {runs.data.total} en el historial
                </Link>
              )}
            </div>
            {runs.data && runs.data.items.length > 0 ? (
              <div className="gallery compact">
                {runs.data.items.map((generation) => (
                  <GenerationCard key={generation.id} generation={generation} />
                ))}
              </div>
            ) : (
              <div className="card card-pad muted small">Cada vez que uses la plantilla, el resultado se guardará aquí y en el historial.</div>
            )}
          </div>
        </div>
      </div>

      <AssetPickerModal
        open={pickerFor !== null}
        onClose={() => setPickerFor(null)}
        max={1}
        title="Elegir imagen"
        onPick={(assets) => {
          const asset = assets[0];
          if (asset && pickerFor) setReplacements((map) => ({ ...map, [pickerFor]: asset }));
        }}
      />
    </div>
  );
}
