import { useState } from 'react';
import {
  FIELD_LIMITS,
  KNOWLEDGE_CATEGORIES,
  SOURCE_TYPES,
} from '../utils/knowledgeStore.js';
import './CaptureForm.css';

const EMPTY_DRAFT = {
  title: '',
  description: '',
  contributor: '',
  category: KNOWLEDGE_CATEGORIES[0],
  sourceType: 'url',
  sourceValue: '',
};

export function CaptureForm({
  onSubmit,
  isConfigured,
  isSubmitting,
  cooldownSeconds,
}) {
  const [draft, setDraft] = useState(EMPTY_DRAFT);
  const [errors, setErrors] = useState({});
  const [serverError, setServerError] = useState(null);
  const [notice, setNotice] = useState(null);

  const isDisabled = !isConfigured || isSubmitting || cooldownSeconds > 0;

  const handleFieldChange = (field, value) => {
    setDraft((prev) => ({ ...prev, [field]: value }));
    if (errors[field]) {
      setErrors((prev) => {
        const next = { ...prev };
        delete next[field];
        return next;
      });
    }
    if (serverError) setServerError(null);
    if (notice) setNotice(null);
  };

  const handleSubmit = async (event) => {
    event.preventDefault();
    setServerError(null);
    setNotice(null);

    const result = await onSubmit(draft);

    if (!result.ok) {
      setErrors(result.errors ?? {});
      if (result.serverError) {
        setServerError(result.serverError);
      }
      return;
    }

    setErrors({});
    setServerError(null);
    setDraft(EMPTY_DRAFT);
    setNotice(`"${result.entry.title}" is now live in the archive.`);
  };

  let submitLabel = 'Publish entry';
  if (!isConfigured) {
    submitLabel = 'Temporarily unavailable';
  } else if (isSubmitting) {
    submitLabel = 'Publishing…';
  } else if (cooldownSeconds > 0) {
    submitLabel = `Wait ${cooldownSeconds}s`;
  }

  return (
    <form className="capture-form" onSubmit={handleSubmit} noValidate>
        {!isConfigured && (
          <div className="capture-form__alert" role="status">
            New submissions are temporarily unavailable while the archive is
            disconnected.
          </div>
        )}

        {serverError && (
          <div className="capture-form__alert" role="alert">
            {serverError}
          </div>
        )}

        <div className="capture-form__grid">
          <div className="capture-field capture-field--full">
            <div className="capture-field__label-row">
              <label htmlFor="ks-title" className="capture-field__label font-mono">
                Title <span aria-hidden="true">*</span>
              </label>
              <span className="capture-field__count font-mono">
                {draft.title.length}/{FIELD_LIMITS.titleMax}
              </span>
            </div>
            <input
              id="ks-title"
              name="title"
              type="text"
              className={`capture-field__input${errors.title ? ' is-invalid' : ''}`}
              value={draft.title}
              maxLength={FIELD_LIMITS.titleMax}
              placeholder="A clear, descriptive title"
              onChange={(e) => handleFieldChange('title', e.target.value)}
              disabled={isSubmitting}
              aria-invalid={Boolean(errors.title)}
              aria-describedby={errors.title ? 'ks-title-error' : undefined}
              required
            />
            {errors.title && (
              <p id="ks-title-error" className="capture-field__error" role="alert">
                {errors.title}
              </p>
            )}
          </div>

          <div className="capture-field capture-field--full">
            <div className="capture-field__label-row">
              <label htmlFor="ks-description" className="capture-field__label font-mono">
                Description <span aria-hidden="true">*</span>
              </label>
              <span className="capture-field__count font-mono">
                {draft.description.length}/{FIELD_LIMITS.descriptionMax}
              </span>
            </div>
            <textarea
              id="ks-description"
              name="description"
              rows={4}
              className={`capture-field__input capture-field__textarea${errors.description ? ' is-invalid' : ''}`}
              value={draft.description}
              maxLength={FIELD_LIMITS.descriptionMax}
              placeholder="Share what you observed or learned."
              onChange={(e) => handleFieldChange('description', e.target.value)}
              disabled={isSubmitting}
              aria-invalid={Boolean(errors.description)}
              aria-describedby={errors.description ? 'ks-description-error' : undefined}
              required
            />
            {errors.description && (
              <p id="ks-description-error" className="capture-field__error" role="alert">
                {errors.description}
              </p>
            )}
          </div>

          <div className="capture-field">
            <label htmlFor="ks-contributor" className="capture-field__label font-mono">
              Your Name <span aria-hidden="true">*</span>
            </label>
            <input
              id="ks-contributor"
              name="contributor"
              type="text"
              className={`capture-field__input${errors.contributor ? ' is-invalid' : ''}`}
              value={draft.contributor}
              maxLength={FIELD_LIMITS.contributorMax}
              placeholder="Name or handle"
              onChange={(e) => handleFieldChange('contributor', e.target.value)}
              disabled={isSubmitting}
              aria-invalid={Boolean(errors.contributor)}
              aria-describedby={errors.contributor ? 'ks-contributor-error' : undefined}
              required
            />
            {errors.contributor && (
              <p id="ks-contributor-error" className="capture-field__error" role="alert">
                {errors.contributor}
              </p>
            )}
          </div>

          <div className="capture-field">
            <label htmlFor="ks-category" className="capture-field__label font-mono">
              Category <span aria-hidden="true">*</span>
            </label>
            <select
              id="ks-category"
              name="category"
              className={`capture-field__input${errors.category ? ' is-invalid' : ''}`}
              value={draft.category}
              onChange={(e) => handleFieldChange('category', e.target.value)}
              disabled={isSubmitting}
              aria-invalid={Boolean(errors.category)}
              aria-describedby={errors.category ? 'ks-category-error' : undefined}
              required
            >
              {KNOWLEDGE_CATEGORIES.map((category) => (
                <option key={category} value={category}>
                  {category}
                </option>
              ))}
            </select>
            {errors.category && (
              <p id="ks-category-error" className="capture-field__error" role="alert">
                {errors.category}
              </p>
            )}
          </div>

          <div className="capture-field capture-field--full">
            <fieldset className="capture-source-type" disabled={isSubmitting}>
              <legend className="capture-field__label font-mono">
                Source Type <span aria-hidden="true">*</span>
              </legend>
              <div className="capture-source-type__options">
                {SOURCE_TYPES.map((option) => (
                  <label key={option.value} className="capture-source-type__option">
                    <input
                      type="radio"
                      name="sourceType"
                      value={option.value}
                      checked={draft.sourceType === option.value}
                      onChange={(e) => handleFieldChange('sourceType', e.target.value)}
                    />
                    <span>{option.label}</span>
                  </label>
                ))}
              </div>
            </fieldset>
          </div>

          <div className="capture-field capture-field--full">
            <div className="capture-field__label-row">
              <label htmlFor="ks-source" className="capture-field__label font-mono">
                {draft.sourceType === 'url' ? 'Source Link' : 'Source Citation'}{' '}
                <span aria-hidden="true">*</span>
              </label>
              <span className="capture-field__count font-mono">
                {draft.sourceValue.length}/{FIELD_LIMITS.sourceMax}
              </span>
            </div>
            <input
              id="ks-source"
              name="sourceValue"
              type={draft.sourceType === 'url' ? 'url' : 'text'}
              className={`capture-field__input${errors.sourceValue ? ' is-invalid' : ''}`}
              value={draft.sourceValue}
              maxLength={FIELD_LIMITS.sourceMax}
              placeholder={
                draft.sourceType === 'url'
                  ? 'https://example.org/source'
                  : 'Book, archive, or field note'
              }
              onChange={(e) => handleFieldChange('sourceValue', e.target.value)}
              disabled={isSubmitting}
              aria-invalid={Boolean(errors.sourceValue)}
              aria-describedby={errors.sourceValue ? 'ks-source-error' : undefined}
              required
            />
            {errors.sourceValue && (
              <p id="ks-source-error" className="capture-field__error" role="alert">
                {errors.sourceValue}
              </p>
            )}
          </div>
        </div>

        <div className="capture-form__footer">
          <p className="capture-form__note">
            {cooldownSeconds > 0
              ? `Please wait ${cooldownSeconds}s before sharing another entry.`
              : 'Published entries appear publicly in the Explore archive.'}
          </p>

          <button
            type="submit"
            className="btn btn--primary"
            disabled={isDisabled}
          >
            {submitLabel}
          </button>
        </div>

        {notice && (
          <div className="capture-form__notice" role="status" aria-live="polite">
            <span>{notice}</span>
            <a href="#explore" className="capture-form__jump font-mono">
              View in Explore ↑
            </a>
          </div>
        )}
      </form>
  );
}
