'use client';

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { NativeSelect } from "@/components/ui/native-select";
import { useState } from 'react';
import { Save, X } from 'lucide-react';
import type { Spark } from '@/types/admin';
import { formatSnakeCaseToTitleCase } from '@/lib/utils';
import { ContentTagEditor } from '@/components/admin/ContentTagEditor';

interface SparkEditorProps {
  spark: Spark | null;
  onSave: (data: Partial<Spark>) => Promise<void>;
  onCancel: () => void;
}

export default function SparkEditor({ spark, onSave, onCancel }: SparkEditorProps) {
    const [isSaving, setIsSaving] = useState(false);
    const [error, setError] = useState('');
    const [formData, setFormData] = useState<Partial<Spark>>(() => ({
        title: spark?.title || '',
        type: spark?.type || '',
        published: spark?.published || false,
        draft: spark?.draft ?? true,
        inReview: spark?.inReview || false,
        futureDirectionIds: spark?.futureDirectionIds || spark?.careerClusters || [],
        dreamCareerIds: spark?.dreamCareerIds || spark?.careerRelevance || [],
        skillIds: spark?.skillIds || [],
        gradeStages: spark?.gradeStages || [],
        topics: spark?.topics || [],
    }));

    const handleSubmit = async (e: React.FormEvent) => {
        e.preventDefault();
        setIsSaving(true);
        setError('');

        try {
            await onSave(formData);
        } catch (error) {
            setError(error instanceof Error ? error.message : 'Unable to save this spark');
        } finally {
            setIsSaving(false);
        }
    };

    const getStatus = () => {
        if (formData.published) return 'published';
        if (formData.inReview) return 'inReview';
        return 'draft';
    };

    const typeValue = formData.type || '';

    const setStatus = (status: string) => {
        setFormData({
            ...formData,
            published: status === 'published',
            draft: status === 'draft',
            inReview: status === 'inReview',
        });
    };

    return (
        <form onSubmit={handleSubmit} className="h-full flex flex-col">
            {/* Header */}
            <div className="flex justify-end border-b bg-background px-4 py-2 sm:px-6">
                <h2 className="sr-only">
                    {spark ? 'Edit Spark' : 'Create New Spark'}
                </h2>
                <div className="flex gap-2">
                    <Button variant="ghost"
                        type="button"
                        onClick={onCancel}
                    >
                        <X size={18} />
                        Cancel
                    </Button>
                    <Button
                        type="submit"
                        disabled={isSaving}
                    >
                        <Save size={18} />
                        {isSaving ? 'Saving...' : 'Save'}
                    </Button>
                </div>
            </div>

            {error ? <p role="alert" className="shrink-0 border-b border-red-200 bg-red-50 px-6 py-3 text-sm text-red-700">{error}</p> : null}

            {/* Form Content */}
            <div className="min-h-0 flex-1 space-y-4 overflow-y-auto p-4 sm:p-6">
                {/* Basic Information */}
                <div className="rounded-lg border bg-background p-4 sm:p-6">
                    <h3 className="text-lg font-semibold mb-4">Basic Information</h3>

                    <div className="space-y-4">
                        <div>
                            <label htmlFor="spark-title" className="block text-sm font-medium mb-1">
                                Title <span className="text-destructive">*</span>
                            </label>
                            <Input id="spark-title"
                                type="text"
                                required
                                value={formData.title || ''}
                                onChange={(e) => setFormData({ ...formData, title: e.target.value })}
                                className="w-full"
                                placeholder="Enter spark title"
 />
                        </div>

                        <div>
                            <label htmlFor="spark-type" className="block text-sm font-medium mb-1">
                                Type <span className="text-destructive">*</span>
                            </label>
                            <div className="flex flex-col gap-2">
                                <Input id="spark-type"
                                    type="text"
                                    required
                                    value={typeValue}
                                    onChange={(e) => setFormData({ ...formData, type: e.target.value })}
                                    className="w-full"
                                    placeholder="e.g. motivation, fact, tip"
 />
                                {typeValue && (
                                    <p className="text-xs text-muted-foreground">
                                        Preview: <span className="font-medium text-primary">{formatSnakeCaseToTitleCase(typeValue)}</span>
                                    </p>
                                )}
                            </div>
                        </div>

                        <div>
                            <label htmlFor="spark-status" className="block text-sm font-medium mb-1">
                                Status <span className="text-destructive">*</span>
                            </label>
                            <NativeSelect id="spark-status"
                                value={getStatus()}
                                onChange={(e) => setStatus(e.target.value)}
                                className="w-full"
                            >
                                <option value="draft">Draft</option>
                                <option value="inReview">In Review</option>
                                <option value="published">Published</option>
                            </NativeSelect>
                        </div>
                    </div>
                </div>
                <ContentTagEditor value={formData} onChange={(tags) => setFormData((current) => ({ ...current, ...tags }))} />
            </div>
        </form>
    );
}
