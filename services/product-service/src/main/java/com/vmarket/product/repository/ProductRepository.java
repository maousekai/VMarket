package com.vmarket.product.repository;

import java.util.List;
import java.util.Optional;

import org.springframework.data.domain.Pageable;
import org.springframework.data.mongodb.repository.MongoRepository;

import com.vmarket.product.model.Product;

public interface ProductRepository extends MongoRepository<Product, String> {
	Optional<Product> findByCreationKey(String creationKey);
	List<Product> findAllBySellerIdAndDeletedAtIsNullOrderByUpdatedAtDesc(String sellerId);
	// Phân trang theo _id gốc (ObjectId lẫn id chuỗi cũ), không dùng "_id > afterId":
	// Mongo không so sánh khác kiểu nên mốc chuỗi bỏ sót toàn bộ ObjectId.
	List<Product> findByShopIdAndDeletedAtIsNull(String shopId, Pageable page);
	List<Product> findByCategoryIdAndDeletedAtIsNull(String categoryId, Pageable page);
	List<Product> findByDeletedAtIsNull(Pageable page);
	List<Product> findAllByDeletedAtIsNullOrderByUpdatedAtDesc();
	boolean existsByCategoryIdAndDeletedAtIsNull(String categoryId);
	boolean existsByBrandIdAndDeletedAtIsNull(String brandId);
	/** Ảnh còn được sản phẩm (chưa xoá) của seller tham chiếu — không được xoá khỏi kho. */
	boolean existsBySellerIdAndImageUrlsAndDeletedAtIsNull(String sellerId, String imageUrl);
}
