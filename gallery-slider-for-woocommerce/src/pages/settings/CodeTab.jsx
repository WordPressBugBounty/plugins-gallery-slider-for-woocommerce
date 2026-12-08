import { __ } from '@wordpress/i18n';
import { useEffect, useRef } from '@wordpress/element';
import { useSelect } from '@wordpress/data';
import { useInstanceId } from '@wordpress/compose';
import { STORE_NAME } from '../../store/constants';
import { useSettings } from './SettingsRow';

/**
 * Code editor settings from `wp_enqueue_code_editor()`, keyed `css` / `js`.
 * A key is false when the user switched syntax highlighting off.
 *
 * @param {string} language "css" or "js".
 * @return {Object|null} Settings, or null for the plain textarea.
 */
const getEditorSettings = ( language ) =>
	( window.wp?.codeEditor?.initialize &&
		window.wcgsCodeEditor?.[ language ] ) ||
	null;

/**
 * Code field: WP core CodeMirror (syntax highlighting, line numbers, linting,
 * bracket matching) in the dark `mbo` theme of the 3.x settings page, or a
 * plain textarea when the code editor is off.
 *
 * @param {Object}   props
 * @param {string}   props.label       Label.
 * @param {string}   props.value       Code.
 * @param {Function} props.onChange    Called with the new code.
 * @param {string}   props.language    "css" or "js".
 * @param {string}   props.placeholder Placeholder.
 * @param {boolean}  props.readOnly    Read only.
 * @param {string}   props.note        Note under the field.
 */
const CodeField = ( {
	label,
	value,
	onChange,
	language = 'css',
	placeholder,
	readOnly = false,
	note = '',
} ) => {
	const id = useInstanceId( CodeField, 'wcgs-code' );
	const textareaRef = useRef( null );
	const editorRef = useRef( null );
	const onChangeRef = useRef( onChange );
	onChangeRef.current = onChange;

	// Init once per mount; value and readOnly are synced by the effects below.
	useEffect( () => {
		const settings = getEditorSettings( language );
		if ( ! settings || ! textareaRef.current ) {
			return undefined;
		}
		const { codemirror } = window.wp.codeEditor.initialize(
			textareaRef.current,
			{
				...settings,
				codemirror: {
					...( settings.codemirror || {} ),
					theme: 'mbo',
					lineNumbers: true,
					lineWrapping: true,
					placeholder,
					readOnly,
					screenReaderLabel: label,
				},
			}
		);
		editorRef.current = codemirror;

		const handleChange = ( editor, change ) => {
			// Values pushed in from the store are not edits.
			if ( 'setValue' !== change.origin ) {
				onChangeRef.current( editor.getValue() );
			}
		};
		codemirror.on( 'change', handleChange );

		// The wrapper is resizable with CSS; repaint CodeMirror when it changes.
		let observer;
		if ( 'undefined' !== typeof window.ResizeObserver ) {
			observer = new window.ResizeObserver( () => codemirror.refresh() );
			observer.observe( codemirror.getWrapperElement() );
		}

		return () => {
			observer?.disconnect();
			codemirror.off( 'change', handleChange );
			codemirror.toTextArea();
			editorRef.current = null;
		};
		// eslint-disable-next-line react-hooks/exhaustive-deps
	}, [] );

	// Settings load, Reset and import change the value outside the editor.
	useEffect( () => {
		const codemirror = editorRef.current;
		const next = value || '';
		if ( codemirror && next !== codemirror.getValue() ) {
			const cursor = codemirror.getCursor();
			codemirror.setValue( next );
			codemirror.setCursor( cursor );
		}
	}, [ value ] );

	// `canEditJs` arrives with the settings, after mount.
	useEffect( () => {
		editorRef.current?.setOption( 'readOnly', readOnly );
	}, [ readOnly ] );

	return (
		<div className="wcgs-code-field">
			{ /* eslint-disable-next-line jsx-a11y/click-events-have-key-events, jsx-a11y/no-noninteractive-element-interactions -- the label already targets the textarea; this forwards the click to CodeMirror's own input. */ }
			<label
				className="wcgs-code-field__label sp-d-block"
				htmlFor={ id }
				onClick={ () => editorRef.current?.focus() }
			>
				{ label }
			</label>
			{ /* Own wrapper: CodeMirror inserts its editor next to the textarea. */ }
			<div className="wcgs-code-field__editor">
				<textarea
					ref={ textareaRef }
					id={ id }
					className="wcgs-code-field__input"
					value={ value || '' }
					onChange={ ( event ) => onChange( event.target.value ) }
					placeholder={ placeholder }
					readOnly={ readOnly }
					spellCheck={ false }
					autoCapitalize="off"
					autoComplete="off"
					rows={ 8 }
				/>
			</div>
			{ note && <div className="wcgs-code-field__note">{ note }</div> }
		</div>
	);
};

/**
 * Additional CSS & JS sub-tab.
 */
const CodeTab = () => {
	const { values, setValues } = useSettings();
	const canEditJs = useSelect(
		( select ) => select( STORE_NAME ).canEditJs(),
		[]
	);

	return (
		<div>
			<CodeField
				label={ __(
					'Additional CSS',
					'gallery-slider-for-woocommerce'
				) }
				value={ values.wcgs_additional_css }
				onChange={ ( code ) =>
					setValues( { wcgs_additional_css: code } )
				}
				placeholder={ '#wpgs-gallery {\n  border-radius: 6px;\n}' }
			/>
			<CodeField
				label={ __(
					'Additional JS',
					'gallery-slider-for-woocommerce'
				) }
				language="js"
				value={ values.wcgs_additional_js }
				onChange={ ( code ) =>
					setValues( { wcgs_additional_js: code } )
				}
				placeholder={ __(
					'// runs after gallery init',
					'gallery-slider-for-woocommerce'
				) }
				readOnly={ ! canEditJs }
				note={
					canEditJs
						? ''
						: __(
								'Only administrators who can post unfiltered HTML can change this script.',
								'gallery-slider-for-woocommerce'
						  )
				}
			/>
		</div>
	);
};

export default CodeTab;
