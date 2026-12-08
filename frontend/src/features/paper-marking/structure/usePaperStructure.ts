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
  const refresh = useCallback(() => setRevision((value) => value + 1), []);
  return { ...resource, refresh };
}

export interface PaperStructureEntry {
  courseCode: string;
  resource: StructureResource;
}

/** Loads registered examination structures for every distinct course selected across paper rows. */
export function usePaperStructures(
  client: ApiClient | null,
  academic: { academicYear?: string; semester?: string; examType?: string },
  courseCodes: readonly string[],
) {
  const academicYear = academic.academicYear?.trim() ?? '';
  const semester = academic.semester?.trim() ?? '';
  const examType = academic.examType?.trim() ?? '';
  const normalizedCodes = Array.from(
    new Set(
      courseCodes.map((code) => code.trim().toUpperCase()).filter(Boolean),
    ),
  );
  const readyToQuery = Boolean(
    client &&
    academicYear &&
    semester &&
    examType &&
    normalizedCodes.length > 0,
  );
  const batchKey = readyToQuery
    ? JSON.stringify([academicYear, semester, examType, normalizedCodes])
    : '';
  const latest = useRef(0);
  const [revision, setRevision] = useState(0);
  const [result, setResult] = useState<{
    client: ApiClient;
    batchKey: string;
    revision: number;
    byCourseCode: Record<string, StructureResource>;
  } | null>(null);

  useEffect(() => {
    if (!client || !batchKey) return;
    const [year, sem, type, codes] = JSON.parse(batchKey) as [
      string,
      string,
      string,
      string[],
    ];
    const controller = new AbortController();
    const sequence = ++latest.current;
    let live = true;

    void Promise.all(
      codes.map(async (courseCode): Promise<[string, StructureResource]> => {
        const selected = {
          courseCode,
          academicYear: year,
          semester: sem,
          examType: type,
        };
        const expectedKey = selectionKey(selected);
        try {
          const data = await client.get(
            path,
            decodePaperStructure,
            controller.signal,
            { ...selected },
          );
          if (data.exists && selectionKey(data.paperStructure) !== expectedKey)
            throw new ApiError('invalid-response');
          return [courseCode, { status: 'ready', data, message: '' }];
        } catch (error: unknown) {
          if (controller.signal.aborted) {
            return [
              courseCode,
              {
                status: 'loading',
                data: null,
                message: 'Loading registered examination structure and quotas…',
              },
            ];
          }
          const failure =
            error instanceof ApiError
              ? error
              : new ApiError('invalid-response');
          return [
            courseCode,
            {
              status: 'error',
              data: null,
              message: failure.validationMessages.join(' ') || failure.message,
            },
          ];
        }
      }),
    ).then((pairs) => {
      if (!live || controller.signal.aborted || sequence !== latest.current)
        return;
      setResult({
        client,
        batchKey,
        revision,
        byCourseCode: Object.fromEntries(pairs),
      });
    });

    return () => {
      live = false;
      controller.abort();
    };
  }, [client, batchKey, revision]);

  const byCourseCode: Record<string, StructureResource> = {};
  if (readyToQuery) {
    const matched =
      result?.client === client &&
      result.batchKey === batchKey &&
      result.revision === revision;
    for (const code of normalizedCodes) {
      byCourseCode[code] =
        matched && result.byCourseCode[code]
          ? result.byCourseCode[code]!
          : {
              status: 'loading',
              data: null,
              message: 'Loading registered examination structure and quotas…',
            };
    }
  }

  const entries: PaperStructureEntry[] = readyToQuery
    ? normalizedCodes.map((courseCode) => ({
        courseCode,
        resource: byCourseCode[courseCode]!,
      }))
    : [];

  const idleResource: StructureResource = {
    status: 'idle',
    data: null,
    message: !client
      ? 'Sign in to load the registered examination structure.'
      : 'Select a course in the paper table, along with academic year, semester and examination type, to load the registered structure.',
  };

  const refresh = useCallback(() => setRevision((value) => value + 1), []);
  return { entries, byCourseCode, idleResource, refresh };
}
