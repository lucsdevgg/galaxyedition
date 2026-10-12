package ai.galaxycut.app.ui

import ai.galaxycut.app.editor.Project

/** Estado compartilhado entre abas: projeto aberto no editor. */
object EditorState {
    @Volatile
    var current: Project? = null
}
