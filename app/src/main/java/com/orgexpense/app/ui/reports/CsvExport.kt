package com.orgexpense.app.ui.reports

import android.content.Context
import android.content.Intent
import androidx.core.content.FileProvider
import com.orgexpense.app.data.model.ExpenseTransaction
import com.orgexpense.app.data.model.TransactionType
import java.io.File
import java.text.SimpleDateFormat
import java.util.Locale

/** Builds a CSV of the given transactions and opens the Android share sheet. */
object CsvExport {

    private val csvDate = SimpleDateFormat("yyyy-MM-dd", Locale.US)

    fun share(
        context: Context,
        orgName: String,
        monthLabel: String,
        txs: List<ExpenseTransaction>,
        categoryNames: Map<String, String>,
    ) {
        val csv = buildString {
            append("Date,Type,Category,Amount,Note\n")
            txs.sortedBy { it.date }.forEach { t ->
                val type = if (t.type == TransactionType.CREDIT) "Credit" else "Debit"
                val category = t.categoryId?.let { categoryNames[it] } ?: ""
                append(escape(csvDate.format(t.date))).append(',')
                append(escape(type)).append(',')
                append(escape(category)).append(',')
                append(t.amount).append(',')
                append(escape(t.note)).append('\n')
            }
        }

        val dir = File(context.cacheDir, "exports").apply { mkdirs() }
        val safeName = (orgName + "_" + monthLabel)
            .replace(Regex("[^A-Za-z0-9]+"), "_")
            .trim('_')
        val file = File(dir, "$safeName.csv")
        file.writeText(csv)

        val uri = FileProvider.getUriForFile(
            context,
            "${context.packageName}.fileprovider",
            file,
        )

        val intent = Intent(Intent.ACTION_SEND).apply {
            type = "text/csv"
            putExtra(Intent.EXTRA_STREAM, uri)
            putExtra(Intent.EXTRA_SUBJECT, "$orgName — $monthLabel expenses")
            addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
        }
        context.startActivity(Intent.createChooser(intent, "Export CSV"))
    }

    private fun escape(value: String): String {
        if (value.isEmpty()) return ""
        val needsQuoting = value.any { it == ',' || it == '"' || it == '\n' || it == '\r' }
        val escaped = value.replace("\"", "\"\"")
        return if (needsQuoting) "\"$escaped\"" else escaped
    }
}
