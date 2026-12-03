// @ts-check
const eslint = require('@eslint/js');
const { defineConfig } = require('eslint/config');
const tseslint = require('typescript-eslint');
const angular = require('angular-eslint');

const externalComponentTemplate = {
  meta: {
    schema: [],
    messages: {
      externalTemplate: 'Move the component template to a colocated HTML file and use templateUrl.',
    },
  },
  create(context) {
    const componentImports = new Set();
    const angularNamespaces = new Set();

    return {
      Program(program) {
        for (const node of program.body) {
          if (node.type !== 'ImportDeclaration' || node.source.value !== '@angular/core') continue;
          for (const specifier of node.specifiers) {
            if (specifier.type === 'ImportSpecifier' && specifier.imported.name === 'Component') {
              componentImports.add(specifier.local.name);
            }
            if (specifier.type === 'ImportNamespaceSpecifier') {
              angularNamespaces.add(specifier.local.name);
            }
          }
        }
      },
      Decorator(node) {
        const call = node.expression;
        if (call.type !== 'CallExpression') return;
        const callee = call.callee;
        const isComponent =
          (callee.type === 'Identifier' && componentImports.has(callee.name)) ||
          (callee.type === 'MemberExpression' &&
            callee.object.type === 'Identifier' &&
            angularNamespaces.has(callee.object.name) &&
            ((!callee.computed && callee.property.name === 'Component') ||
              (callee.computed && callee.property.value === 'Component')));
        const metadata = call.arguments[0];
        if (!isComponent || metadata?.type !== 'ObjectExpression') return;

        for (const property of metadata.properties) {
          if (
            property.type === 'Property' &&
            ((!property.computed && property.key.name === 'template') ||
              property.key.value === 'template')
          ) {
            context.report({ node: property, messageId: 'externalTemplate' });
          }
        }
      },
    };
  },
};

module.exports = defineConfig([
  {
    files: ['**/*.ts'],
    extends: [
      eslint.configs.recommended,
      tseslint.configs.recommended,
      tseslint.configs.stylistic,
      angular.configs.tsRecommended,
    ],
    processor: angular.processInlineTemplates,
    rules: {
      // Existing components use Angular 21's default change detection.
      '@angular-eslint/prefer-on-push-component-change-detection': 'off',
      '@angular-eslint/directive-selector': [
        'error',
        {
          type: 'attribute',
          prefix: 'app',
          style: 'camelCase',
        },
      ],
      '@angular-eslint/component-selector': [
        'error',
        {
          type: 'element',
          prefix: 'app',
          style: 'kebab-case',
        },
      ],
    },
  },
  {
    files: ['src/**/*.ts'],
    ignores: ['**/*.spec.ts', '**/*.test.ts'],
    plugins: { local: { rules: { 'external-component-template': externalComponentTemplate } } },
    rules: { 'local/external-component-template': 'error' },
  },
  {
    files: ['**/*.html'],
    extends: [angular.configs.templateRecommended, angular.configs.templateAccessibility],
    rules: {},
  },
]);
