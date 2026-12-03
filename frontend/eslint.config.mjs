import js from '@eslint/js';
import stylistic from '@stylistic/eslint-plugin';
import angular from 'angular-eslint';
import prettier from 'eslint-config-prettier';
import { defineConfig } from 'eslint/config';
import globals from 'globals';
import tseslint from 'typescript-eslint';
import { architecturePlugin, localizationPlugin } from './eslint-rules.mjs';

const controlStatements = ['if', 'for', 'while', 'do', 'switch', 'try'];
const variableStatements = ['const', 'let', 'var'];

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
            ((!callee.computed && callee.property.name === 'Component') || (callee.computed && callee.property.value === 'Component')));
        const metadata = call.arguments[0];

        if (!isComponent || metadata?.type !== 'ObjectExpression') return;

        for (const property of metadata.properties) {
          if (
            property.type === 'Property' &&
            ((!property.computed && property.key.name === 'template') || property.key.value === 'template')
          ) {
            context.report({ node: property, messageId: 'externalTemplate' });
          }
        }
      },
    };
  },
};

export default defineConfig(
  { ignores: ['**/node_modules/**', '**/dist/**', '**/build/**', '**/coverage/**', '**/.angular/**'] },
  {
    files: ['**/*.{js,mjs,cjs,ts}'],
    extends: [js.configs.recommended],
    rules: { 'no-var': 'error', 'prefer-const': 'error' },
  },
  {
    files: ['*.{js,mjs,cjs}', '**/*.{test,spec}.{ts,js,mjs}'],
    languageOptions: { globals: globals.node },
  },
  {
    files: ['src/**/*.ts'],
    extends: [tseslint.configs.recommended, tseslint.configs.stylistic, angular.configs.tsRecommended],
    languageOptions: { globals: globals.browser },
    processor: angular.processInlineTemplates,
    plugins: { architecture: architecturePlugin },
    rules: {
      'architecture/boundaries': 'error',
      // Existing components use Angular 21's default change detection.
      '@angular-eslint/prefer-on-push-component-change-detection': 'off',
      '@angular-eslint/directive-selector': ['error', { type: 'attribute', prefix: 'app', style: 'camelCase' }],
      '@angular-eslint/component-selector': ['error', { type: 'element', prefix: 'app', style: 'kebab-case' }],
    },
  },
  {
    files: ['src/**/*.ts'],
    ignores: ['**/*.spec.ts', '**/*.test.ts'],
    plugins: { local: { rules: { 'external-component-template': externalComponentTemplate } } },
    rules: {
      'local/external-component-template': 'error',
      '@angular-eslint/component-max-inline-declarations': ['error', { template: 0, styles: 0, animations: 0 }],
      '@angular-eslint/consistent-component-styles': ['error', 'string'],
      '@angular-eslint/relative-url-prefix': 'error',
      '@angular-eslint/use-component-view-encapsulation': 'error',
      '@angular-eslint/prefer-standalone': 'error',
    },
  },
  {
    files: ['**/*.html'],
    extends: [angular.configs.templateRecommended, angular.configs.templateAccessibility],
  },
  {
    files: ['src/**/*.html'],
    plugins: { localization: localizationPlugin },
    rules: { 'localization/translated-text': 'error' },
  },
  prettier,

  // Code readability and vertical spacing.
  {
    files: ['**/*.{js,mjs,cjs,ts}'],
    plugins: {
      '@stylistic': stylistic,
    },
    rules: {
      '@stylistic/padding-line-between-statements': [
        'error',

        // Blank lines before control statements; consecutive single-line ifs may stay together.
        { blankLine: 'always', prev: '*', next: controlStatements },
        { blankLine: 'any', prev: 'if', next: 'if' },

        // Blank lines after braced ifs and other control statements.
        {
          blankLine: 'always',
          prev: [{ selector: 'IfStatement[consequent.type="BlockStatement"]' }, 'for', 'while', 'do', 'switch', 'try'],
          next: '*',
        },

        // Blank lines before return and throw statements.
        { blankLine: 'always', prev: '*', next: ['return', 'throw'] },

        // Blank lines after variable declarations.
        { blankLine: 'always', prev: variableStatements, next: '*' },

        // Allow consecutive variable declarations.
        {
          blankLine: 'any',
          prev: variableStatements,
          next: variableStatements,
        },

        // Blank lines after imports.
        { blankLine: 'always', prev: 'import', next: '*' },
        { blankLine: 'any', prev: 'import', next: 'import' },

        // Blank lines before and after structural declarations.
        {
          blankLine: 'always',
          prev: '*',
          next: ['class', 'function', 'interface', 'type', 'enum'],
        },
        {
          blankLine: 'always',
          prev: ['class', 'function', 'interface', 'type', 'enum'],
          next: '*',
        },
      ],

      // Separate class methods while allowing grouped fields.
      '@stylistic/lines-between-class-members': [
        'error',
        {
          enforce: [
            { blankLine: 'always', prev: '*', next: 'method' },
            { blankLine: 'always', prev: 'method', next: '*' },
          ],
        },
        {
          exceptAfterOverload: true,
        },
      ],

      // Prevent excessive vertical spacing.
      '@stylistic/no-multiple-empty-lines': [
        'error',
        {
          max: 1,
          maxBOF: 0,
          maxEOF: 0,
        },
      ],

      // Allow brace-less control statements only when the body fits on a single line.
      curly: ['error', 'multi-line'],

      // Enforce consistent brace placement and multiline blocks.
      '@stylistic/brace-style': [
        'error',
        '1tbs',
        {
          allowSingleLine: false,
        },
      ],

      // Require spacing inside inline blocks.
      '@stylistic/block-spacing': ['error', 'always'],
    },
  },
);
