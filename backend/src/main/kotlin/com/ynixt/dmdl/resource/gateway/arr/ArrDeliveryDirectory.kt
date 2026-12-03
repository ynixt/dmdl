package com.ynixt.dmdl.resource.gateway.arr

import com.ynixt.dmdl.application.config.StorageProperties
import com.ynixt.dmdl.domain.gateway.ArrDeliveryGateway
import com.ynixt.dmdl.domain.model.ArrCategory
import com.ynixt.dmdl.domain.model.DownloadRequest
import com.ynixt.dmdl.domain.model.OrganizationRenderer
import org.springframework.stereotype.Component
import java.nio.file.DirectoryNotEmptyException
import java.nio.file.FileAlreadyExistsException
import java.nio.file.Files
import java.nio.file.LinkOption.NOFOLLOW_LINKS
import java.nio.file.Path
import java.nio.file.attribute.BasicFileAttributes

@Component
class ArrDeliveryDirectory(
    storage: StorageProperties,
) : ArrDeliveryGateway {
    private val mediaRoot = Path.of(storage.root).toAbsolutePath().normalize()
    override val root: Path = mediaRoot.resolve(".arr")

    override fun prepare(category: ArrCategory): Path {
        val directory = root.resolve(category.label)
        Files.createDirectories(mediaRoot)
        for (component in listOf(root, directory)) {
            if (!Files.exists(component, NOFOLLOW_LINKS)) {
                try {
                    Files.createDirectory(component)
                } catch (_: FileAlreadyExistsException) {
                    // Another grab can create the same category directory.
                }
            }
            require(Files.isDirectory(component, NOFOLLOW_LINKS) && !Files.isSymbolicLink(component)) {
                "Arr delivery directory is invalid"
            }
        }
        OrganizationRenderer().validateParents(mediaRoot, directory)
        require(Files.isWritable(directory)) { "Arr delivery directory is not writable" }
        return directory
    }

    override fun delete(
        request: DownloadRequest,
        category: ArrCategory,
    ) {
        val path = request.execution.finalPath?.let(Path::of) ?: return
        val directory = root.resolve(category.label).resolve(request.id.toString())
        require(path.isAbsolute && path.normalize() == path && path.parent == directory)
        if (!Files.exists(directory, NOFOLLOW_LINKS)) return
        require(directory.toRealPath() == mediaRoot.toRealPath().resolve(mediaRoot.relativize(directory)))
        var ancestor = directory
        while (ancestor != mediaRoot) {
            require(Files.isDirectory(ancestor, NOFOLLOW_LINKS) && !Files.isSymbolicLink(ancestor))
            ancestor = ancestor.parent
        }
        if (Files.exists(path, NOFOLLOW_LINKS)) {
            val attrs = Files.readAttributes(path, BasicFileAttributes::class.java, NOFOLLOW_LINKS)
            val fileKey = attrs.fileKey()?.toString()
            require(
                attrs.isRegularFile && fileKey != null && fileKey == request.execution.deliveryFileKey &&
                    attrs.size() == request.execution.outputSize,
            ) {
                "Arr delivery file identity changed"
            }
            Files.deleteIfExists(path)
        }
        try {
            Files.deleteIfExists(directory)
        } catch (_: DirectoryNotEmptyException) {
            // Files created by the importer or another application belong to that application.
        }
    }
}
