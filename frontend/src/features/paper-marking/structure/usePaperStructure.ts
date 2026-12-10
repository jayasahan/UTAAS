import { useCallback, useEffect, useRef, useState } from 'react';
import { ApiError, type ApiClient } from '../../../services/apiClient';
import {
  decodePaperStructure,
  selectionKey,
  structureSelection,
  type PaperStructureResponse,
} from './contracts';

export type StructureResource = {
  status: 'idle' | 'loading' | 'error' | 'ready';
  data: PaperStructureResponse | null;
  message: string;
};
const path = '/requests/paper-marking/paper-structure';

/** Identifies every result by both client and academic selection, including before effects run. */
export function usePaperStructure(client: ApiClient | null, academic: unknown) {
  const selected = structureSelection(academic);
  const key = selectionKey(selected);
  const latest = useRef(0);
  const [revision, setRevision] = useState(0);
  const [result, setResult] = useState<{
    client: ApiClient;
    key: string;
    revision: number;
    resource: StructureResource;
  } | null>(null);
  useEffect(() => {
    if (!client || !key) return;
    const [courseCode, academicYear, semester, examType] = JSON.parse(key) as [
      string,
      string,
      string,
      string,
    ];
    const selected = { courseCode, academicYear, semester, examType };
    const controller = new AbortController();
    const sequence = ++latest.current;
    let live = true;
    void client
      .get(path, decodePaperStructure, controller.signal, { ...selected })
      .then((data) => {
        if (data.exists && selectionKey(data.paperStructure) !== key)
          throw new ApiError('invalid-response');
        if (live && sequence === latest.current)
          setResult({
            client,
            key,
            revision,
            resource: { status: 'ready', data, message: '' },
          });
      })
      .catch((error: unknown) => {
        if (!live || controller.signal.aborted || sequence !== latest.current)
          return;
        const failure =
          error instanceof ApiError ? error : new ApiError('invalid-response');
        setResult({
          client,
          key,
          revision,
          resource: {
            status: 'error',
            data: null,
            message: failure.validationMessages.join(' ') || failure.message,
          },
        });
      });
    return () => {
      live = false;
      controller.abort();
    };
  }, [client, key, revision]);
  const resource: StructureResource =
    !client || !selected
      ? {
          status: 'idle',
          data: null,
          message: !client
            ? 'Sign in to load the registered examination structure.'
            : 'Select a course, academic year, semester and examination type to load the registered structure.',
        }
      : result?.client === client &&
          result.key === key &&
          result.revision === revision
        ? result.resource
        : {
            status: 'loading',
            data: null,
            message: 'Loading registered examination structure and quotas…',
          };
  const refresh = useCallback(
    () => setRevision((value) => value + 1),
    [setRevision],
  );
  return { ...resource, refresh };
}

export interface PaperStructureTarget {
  courseCode: string;
  semester: string;
  examType?: string;
}

export function structureMapKey(
  courseCode: string,
  semester: string,
  examType = '',
): string {
  const code = courseCode.trim().toUpperCase();
  const sem = semester.trim();
  const type = examType.trim();
  if (sem && type) return `${code}::${sem}::${type}`;
  return sem ? `${code}::${sem}` : code;
}

export interface PaperStructureEntry {
  key: string;
  courseCode: string;
  semester: string;
  examType: string;
  resource: StructureResource;
}

/** Loads registered examination structures for every distinct (course, semester, examType) selected across paper rows. */
export function usePaperStructures(
  client: ApiClient | null,
  academic: { academicYear?: string; semester?: string; examType?: string },
  targets: readonly (string | PaperStructureTarget)[],
) {
  const academicYear = academic.academicYear?.trim() ?? '';
  const defaultSemester = academic.semester?.trim() ?? '';
  const defaultExamType = academic.examType?.trim() ?? '';
  const normalizedTargets: Array<{
    courseCode: string;
    semester: string;
    examType: string;
  }> = [];
  const seenKeys = new Set<string>();
  for (const item of targets) {
    const courseCode = (typeof item === 'string' ? item : item.courseCode)
      .trim()
      .toUpperCase();
    const semester = (
      typeof item === 'string'
        ? defaultSemester
        : item.semester || defaultSemester
    ).trim();
    const examType = (
      typeof item === 'string'
        ? defaultExamType
        : item.examType || defaultExamType
    ).trim();
    if (!courseCode || !semester || !examType) continue;
    const key = structureMapKey(courseCode, semester, examType);
    if (seenKeys.has(key)) continue;
    seenKeys.add(key);
    normalizedTargets.push({ courseCode, semester, examType });
  }
  const readyToQuery = Boolean(
    client && academicYear && normalizedTargets.length > 0,
  );
  const batchKey = readyToQuery
    ? JSON.stringify([academicYear, normalizedTargets])
    : '';
  const latest = useRef(0);
  const [revision, setRevision] = useState(0);
  const [result, setResult] = useState<{
    client: ApiClient;
    batchKey: string;
    revision: number;
    byKey: Record<string, StructureResource>;
  } | null>(null);

  useEffect(() => {
    if (!client || !batchKey) return;
    const [year, items] = JSON.parse(batchKey) as [
      string,
      Array<{ courseCode: string; semester: string; examType: string }>,
    ];
    const controller = new AbortController();
    const sequence = ++latest.current;
    let live = true;

    void Promise.all(
      items.map(
        async ({
          courseCode,
          semester,
          examType,
        }): Promise<[string, StructureResource]> => {
          const mapKey = structureMapKey(courseCode, semester, examType);
          const selected = {
            courseCode,
            academicYear: year,
            semester,
            examType,
          };
          const expectedKey = selectionKey(selected);
          try {
            const data = await client.get(
              path,
              decodePaperStructure,
              controller.signal,
              { ...selected },
            );
            if (
              data.exists &&
              selectionKey(data.paperStructure) !== expectedKey
            )
              throw new ApiError('invalid-response');
            return [mapKey, { status: 'ready', data, message: '' }];
          } catch (error: unknown) {
            if (controller.signal.aborted) {
              return [
                mapKey,
                {
                  status: 'loading',
                  data: null,
                  message:
                    'Loading registered examination structure and quotas…',
                },
              ];
            }
            const failure =
              error instanceof ApiError
                ? error
                : new ApiError('invalid-response');
            return [
              mapKey,
              {
                status: 'error',
                data: null,
                message:
                  failure.validationMessages.join(' ') || failure.message,
              },
            ];
          }
        },
      ),
    ).then((pairs) => {
      if (!live || controller.signal.aborted || sequence !== latest.current)
        return;
      setResult({
        client,
        batchKey,
        revision,
        byKey: Object.fromEntries(pairs),
      });
    });

    return () => {
      live = false;
      controller.abort();
    };
  }, [client, batchKey, revision]);

  const byKey: Record<string, StructureResource> = {};
  if (readyToQuery) {
    const matched =
      result?.client === client &&
      result.batchKey === batchKey &&
      result.revision === revision;
    for (const target of normalizedTargets) {
      const key = structureMapKey(
        target.courseCode,
        target.semester,
        target.examType,
      );
      byKey[key] =
        matched && result.byKey[key]
          ? result.byKey[key]!
          : {
              status: 'loading',
              data: null,
              message: 'Loading registered examination structure and quotas…',
            };
    }
  }

  const entries: PaperStructureEntry[] = readyToQuery
    ? normalizedTargets.map((target) => {
        const key = structureMapKey(
          target.courseCode,
          target.semester,
          target.examType,
        );
        return {
          key,
          courseCode: target.courseCode,
          semester: target.semester,
          examType: target.examType,
          resource: byKey[key]!,
        };
      })
    : [];

  const idleResource: StructureResource = {
    status: 'idle',
    data: null,
    message: !client
      ? 'Sign in to load the registered examination structure.'
      : 'Select a semester, course, and examination type in the paper table, along with academic year, to load the registered structure.',
  };

  const refresh = useCallback(
    () => setRevision((value) => value + 1),
    [setRevision],
  );
  return { entries, byKey, idleResource, refresh };
}
