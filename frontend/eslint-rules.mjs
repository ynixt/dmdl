import { dirname, isAbsolute, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const appRoot = fileURLToPath(new URL('./src/app/', import.meta.url));
const commonAreas = new Set(['core', 'shared', 'shell']);

function appArea(file) {
  const path = relative(appRoot, file);
  const [area, ...segments] = path.split(sep);

  if (area === '..' || isAbsolute(path) || segments.length === 0) return;

  return {
    layer: commonAreas.has(area) ? area : 'feature',
    feature: area,
    privateState: segments.includes('data-access') || /\.store(?:\.[cm]?[jt]s)?$/.test(segments.at(-1)),
  };
}

export const architecturePlugin = {
  rules: {
    boundaries: {
      meta: {
        schema: [],
        messages: { forbidden: '{{source}} cannot depend on {{target}} through {{specifier}}.' },
      },
      create(context) {
        const file = context.physicalFilename;
        const source = appArea(file);

        if (!source || /\.(?:test|spec)\.ts$/.test(file)) return {};

        function check(node) {
          const specifier = node.source?.value;

          if (typeof specifier !== 'string' || !specifier.startsWith('.')) return;

          const target = appArea(resolve(dirname(file), specifier));

          if (!target) return;

          const forbidden =
            (source.layer === 'core' && target.layer !== 'core') ||
            (source.layer === 'shared' && ['feature', 'shell'].includes(target.layer)) ||
            (source.layer === 'feature' && target.layer === 'shell') ||
            (source.layer === 'feature' && target.layer === 'feature' && source.feature !== target.feature && target.privateState);

          if (forbidden) {
            context.report({
              node: node.source,
              messageId: 'forbidden',
              data: { source: source.feature, target: target.feature, specifier },
            });
          }
        }

        return { ImportDeclaration: check, ExportNamedDeclaration: check, ExportAllDeclaration: check, ImportExpression: check };
      },
    },
  },
};

const translatedAttributes = new Set(['label', 'title', 'placeholder', 'alt', 'aria-label', 'aria-description']);
const technicalNames = new Set([
  'Debrid Media Downloader',
  'AIOMetadata',
  'AIOStreams',
  'aria2',
  'backend',
  'nginx',
  'LATAM',
  'IPv6',
  '· HTTP',
  '(KiB/s)',
  '(MiB)',
  'MiB/s',
  '(s)',
]);

export const localizationPlugin = {
  rules: {
    'translated-text': {
      meta: {
        schema: [],
        messages: { translate: 'Use ngx-translate and the en-US and pt-BR catalogs for interface text.' },
      },
      create(context) {
        if (/\.(?:spec|test)\.ts$/.test(context.physicalFilename)) return {};

        const { convertNodeSourceSpanToLoc } = context.sourceCode.parserServices;

        function report(node, text) {
          const value = text.replace(/\s+/g, ' ').trim();

          if (/\p{L}/u.test(value) && !technicalNames.has(value)) {
            context.report({ loc: convertNodeSourceSpanToLoc(node.sourceSpan), messageId: 'translate' });
          }
        }

        return {
          Text(node) {
            report(node, node.value);
          },
          BoundText(node) {
            for (const text of node.value.ast.strings ?? []) {
              report(node, text);
            }
          },
          TextAttribute(node) {
            if (node.name === 'placeholder' && /^(?:https?:\/\/|\/)/.test(node.value)) return;

            if (translatedAttributes.has(node.name)) {
              report(node, node.value);
            }
          },
        };
      },
    },
  },
};
